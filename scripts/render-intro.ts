/* Records the intro (gate → tap → … → the site visible) as real-time video + audio from Chrome's own tab
   capture, so the WebAudio score/foley and the music-clocked cuts come out exactly as a visitor sees them.
   Needs a production server running (bun run build && bun run start -p 3312) and ffmpeg.
     bun scripts/render-intro.ts                 desktop 1920×1080 + portrait 1080×1920
     bun scripts/render-intro.ts desktop         just one
   Output: ../renders/intro-<name>.mp4 (60fps H.264 + AAC). A Chrome window opens while it records; its
   sound is muted locally (it's still captured). */
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const URL_ = process.env.URL ?? "http://localhost:3312/";
const OUT = join(import.meta.dir, "../../renders");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SIZES = {
  desktop: { w: 1920, h: 1080, dpr: 1, mobile: false },
  portrait: { w: 360, h: 640, dpr: 3, mobile: true }, // → 1080×1920
};
const want = (process.argv[2] ? [process.argv[2]] : Object.keys(SIZES)) as (keyof typeof SIZES)[];
mkdirSync(OUT, { recursive: true });

// tiny receiver for the recording
let got!: (b: Uint8Array) => void;
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (req.method === "OPTIONS") return new Response(null, { headers: h });
    got(new Uint8Array(await req.arrayBuffer()));
    return new Response("ok", { headers: h });
  },
});

for (const name of want) {
  const sz = SIZES[name];
  const prof = join(import.meta.dir, `../.render-chrome-${name}`);
  const port = 9400 + Math.floor(Math.random() * 400);
  const ch = Bun.spawn([
    CHROME, `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--no-first-run", "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required", "--auto-accept-this-tab-capture", "--force-color-profile=srgb",
    `--window-size=${Math.min(sz.w, 1600)},${Math.min(sz.h, 1000) + 120}`, "about:blank",
  ], { stdout: "ignore", stderr: "ignore" });
  let tabs: { type: string; webSocketDebuggerUrl: string }[] = [];
  for (let i = 0; i < 100 && !tabs.length; i++) {
    try { tabs = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t: { type: string }) => t.type === "page"); } catch {}
    await Bun.sleep(100);
  }
  const ws = new WebSocket(tabs[0].webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pend = new Map<number, (v: { result?: { result?: { value?: unknown } } }) => void>();
  ws.onmessage = (e) => { const m = JSON.parse(e.data as string); if (m.id) pend.get(m.id)?.(m); };
  const send = (method: string, params: object = {}) => new Promise<{ result?: { result?: { value?: unknown } } }>((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expression: string, userGesture = false) => (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture })).result?.result?.value;

  await send("Emulation.setDeviceMetricsOverride", { width: sz.w, height: sz.h, deviceScaleFactor: sz.dpr, mobile: sz.mobile });
  if (sz.mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
  await send("Page.navigate", { url: URL_ });
  for (let i = 0; i < 200 && !(await ev("!!document.querySelector('#intro .gate')")); i++) await Bun.sleep(100);
  await Bun.sleep(4000); // gate: plates decode, chalk bakes

  const recv = new Promise<Uint8Array>((r) => (got = r));
  const started = await ev(`(async () => {
    const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60 }, audio: { suppressLocalAudioPlayback: true }, preferCurrentTab: true, selfBrowserSurface: "include", systemAudio: "include" });
    const mime = ["video/mp4;codecs=avc1.640033,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(s, { mimeType: mime, videoBitsPerSecond: 40e6, audioBitsPerSecond: 256e3 });
    const parts = [];
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    rec.onstop = async () => { s.getTracks().forEach((t) => t.stop()); await fetch("http://localhost:${server.port}/", { method: "POST", body: new Blob(parts) }); };
    rec.start(1000);
    window.__rec = rec;
    return mime + " / audio tracks: " + s.getAudioTracks().length;
  })()`, true);
  console.log(name, "recording:", started);
  await Bun.sleep(600);
  const cx = sz.w / 2, cy = sz.h / 2;
  if (sz.mobile) {
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx, y: cy }] });
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else {
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx, y: cy, button: "left", clickCount: 1 });
  }
  // until the intro hands over to the site, then a second of the site
  for (let i = 0; i < 1200 && (await ev("!!document.getElementById('intro')")); i++) await Bun.sleep(100);
  await Bun.sleep(1000);
  await ev("window.__rec.stop()");
  const bytes = await recv;
  const raw = join(OUT, `.intro-${name}.raw`);
  writeFileSync(raw, bytes);
  ch.kill();
  rmSync(prof, { recursive: true, force: true });
  const mp4 = join(OUT, `intro-${name}.mp4`);
  const vf = `scale=${sz.w * sz.dpr}:${sz.h * sz.dpr}:flags=lanczos,fps=60`;
  const ff = Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, "-vf", vf, "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", mp4]);
  if (ff.exitCode) console.error(name, "ffmpeg failed:", ff.stderr.toString());
  else rmSync(raw);
  console.log(name, "→", mp4);
}
server.stop();
process.exit(0);
