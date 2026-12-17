/* Renders the intro's PICTURE (see src/lib/introVideo.ts), no sound, in two encodings of the same frames:
   public/intro/<name>.mp4 (HEVC 10-bit, for Safari) and <name>.h264.mp4 (H.264, for Chrome and the rest).
   Unlike render-intro.ts this doesn't record the screen in real time. It puts the page on a virtual clock
   (timers, rAF, performance.now, the audio clock, every CSS animation), steps it 1/60 s at a time in
   headless Chrome and screenshots each step, so no frame is ever dropped or late.
   Frame k shows the intro k/60 s after the first cut; the browser plays it locked to the music clock.
   Left out on purpose, because they run live on top of the video: the flashes (HDR), the film grain, the buttons.
     bun run build && bun run start -p 3312
     bun scripts/render-video.ts [desktop|portrait|tablet]     (no name = all three)
   Re-run it whenever the intro's frames, copy, plates or ref-map.json change.
     CRF=29 …  HEVC quality (lower = better, bigger)   CRF264=26 …  the same for H.264  SHOT=dir …  also keep every 30th frame as a png, to look at */
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.URL ?? "http://localhost:3312/";
const OUT = join(import.meta.dir, "../public/intro");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const CRF = process.env.CRF ?? "29";
const CRF264 = process.env.CRF264 ?? "26";
const FPS = 60;
// css viewport → video size. Keep the aspect ratios in step with VARIANTS in src/lib/introVideo.ts
const SIZES = {
  desktop: { w: 1440, h: 810, W: 2560, H: 1440 },
  portrait: { w: 396, h: 704, W: 1080, H: 1920 },
  tablet: { w: 834, h: 1112, W: 1440, H: 1920 },
};
type Name = keyof typeof SIZES;
const want = (process.argv[2] ? [process.argv[2]] : Object.keys(SIZES)) as Name[];
for (const n of want) if (!(n in SIZES)) throw new Error(`unknown size "${n}" (use ${Object.keys(SIZES).join(" / ")})`);
mkdirSync(OUT, { recursive: true });

/* runs before the page's own code; does nothing until __v.arm() */
const CLOCK = `(() => {
  const V = (window.__v = { on: false, t: 0, t0: null, ended: false });
  const R = { st: setTimeout.bind(window), ct: clearTimeout.bind(window), si: setInterval.bind(window), ci: clearInterval.bind(window), raf: requestAnimationFrame.bind(window), caf: cancelAnimationFrame.bind(window), pn: performance.now.bind(performance) };
  let id = 1e9, timers = new Map(), rafs = new Map();
  window.setTimeout = (f, ms = 0, ...a) => { if (!V.on) return R.st(f, ms, ...a); timers.set(++id, { at: V.t + Math.max(0, +ms || 0), f: () => f(...a) }); return id; };
  window.setInterval = (f, ms = 0, ...a) => { if (!V.on) return R.si(f, ms, ...a); const e = Math.max(1, +ms || 0); timers.set(++id, { at: V.t + e, every: e, f: () => f(...a) }); return id; };
  window.clearTimeout = window.clearInterval = (i) => { if (!timers.delete(i)) { R.ct(i); R.ci(i); } };
  window.requestAnimationFrame = (f) => { if (!V.on) return R.raf(f); rafs.set(++id, f); return id; };
  window.cancelAnimationFrame = (i) => { if (!rafs.delete(i)) R.caf(i); };
  performance.now = () => (V.on ? V.t : R.pn());
  const get = (proto, k, f) => { const d = Object.getOwnPropertyDescriptor(proto, k); if (d) Object.defineProperty(proto, k, { configurable: true, get() { return V.on ? f() : d.get.call(this); } }); };
  get(BaseAudioContext.prototype, "currentTime", () => V.t / 1000);
  get(AudioContext.prototype, "outputLatency", () => 0);
  get(AudioContext.prototype, "baseLatency", () => 0);
  // the track (the one long buffer) starts exactly on the first cut
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, ...a) { if (V.on && this.buffer && this.buffer.duration > 20) V.t0 = when * 1000; return start.call(this, when, ...a); };
  // let React commit (its scheduler runs on real MessageChannel tasks)
  const ch = new MessageChannel(); let wake; ch.port1.onmessage = () => wake();
  const tick = () => new Promise((r) => { wake = r; ch.port2.postMessage(0); });
  const settle = async () => { for (let i = 0; i < 4; i++) await tick(); };
  const born = new WeakMap();
  const pose = () => { for (const a of document.getAnimations()) { if (a.timeline !== document.timeline) continue; if (!born.has(a)) { born.set(a, V.t); a.pause(); } a.currentTime = V.t - born.get(a); } };
  V.arm = () => { V.t = R.pn(); V.on = true; pose(); };
  V.to = async (t) => {
    for (;;) {
      let k = null, e = null;
      for (const [i, x] of timers) if (x.at <= t && (!e || x.at < e.at)) { k = i; e = x; }
      if (!e) break;
      V.t = Math.max(V.t, e.at);
      if (e.every) e.at += e.every; else timers.delete(k);
      e.f();
      if (!e.every) { await settle(); pose(); }
    }
    V.t = t;
    const q = rafs; rafs = new Map();
    for (const f of q.values()) f(t);
    await settle();
    pose();
    const intro = document.getElementById("intro");
    V.ended = !intro || intro.classList.contains("launching");
    return V.ended;
  };
})();`;
const HIDE = ".strobe,.chrome,nextjs-portal{display:none!important}";

async function render(name: Name) {
  const z = SIZES[name], prof = mkdtempSync(join(tmpdir(), "intro-chrome-")), port = 9400 + Math.floor(Math.random() * 400);
  const ch = Bun.spawn([CHROME, "--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--no-first-run", "--mute-audio",
    "--autoplay-policy=no-user-gesture-required", "--force-color-profile=srgb", "--hide-scrollbars", "about:blank"], { stdout: "ignore", stderr: "ignore" });
  const tmp = join(prof, "out.mp4"), dest = join(OUT, `${name}.mp4`);
  const tmp264 = join(prof, "out.h264.mp4"), dest264 = join(OUT, `${name}.h264.mp4`);
  let ws: WebSocket | undefined;
  try {
    let url = "";
    for (let i = 0; i < 100 && !url; i++) {
      try { url = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t: { type: string }) => t.type === "page")?.webSocketDebuggerUrl ?? ""; } catch {}
      if (!url) await Bun.sleep(100);
    }
    if (!url) throw new Error("Chrome didn't come up");
    const sock = (ws = new WebSocket(url));
    await new Promise((r) => (sock.onopen = r));
    type Msg = { id?: number; error?: { message: string }; result?: { data?: string; result?: { value?: unknown }; exceptionDetails?: { exception?: { description?: string } } } };
    let id = 0;
    const pend = new Map<number, (m: Msg) => void>();
    sock.onmessage = (e) => { const m = JSON.parse(e.data as string) as Msg; if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id); } };
    const send = (method: string, params: object = {}) => new Promise<NonNullable<Msg["result"]>>((res, rej) => {
      const i = ++id, to = setTimeout(() => rej(new Error("timed out: " + method)), 60e3);
      pend.set(i, (m) => { clearTimeout(to); if (m.error) rej(new Error(m.error.message)); else res(m.result!); });
      sock.send(JSON.stringify({ id: i, method, params }));
    });
    const ev = async (expression: string) => {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
      return r.result?.value;
    };
    await send("Emulation.setDeviceMetricsOverride", { width: z.w, height: z.h, deviceScaleFactor: z.W / z.w, mobile: false });
    await send("Page.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: CLOCK });
    const u = new URL(BASE);
    u.searchParams.set("video", "0"); // the live intro…
    u.searchParams.set("perf", "film,hdr"); // …without the layers that stay live in Safari
    await send("Page.navigate", { url: u.href });
    for (let i = 0; !(await ev("!!document.querySelector('#intro .gate')")); i++) { if (i > 200) throw new Error("no intro at " + u); await Bun.sleep(100); }
    await ev(`document.head.append(Object.assign(document.createElement("style"),{textContent:${JSON.stringify(HIDE)}}))`);
    for (let i = 0; !(await ev("document.documentElement.dataset.introReady === '1'")); i++) { if (i > 600) throw new Error("plates/chalk never finished"); await Bun.sleep(100); }
    await ev("__v.arm(); document.getElementById('intro').click()");
    for (let i = 0; (await ev("__v.t0")) == null; i++) { if (i > 100) throw new Error("the track never started (is ref mode on?)"); await Bun.sleep(100); }
    const t0 = (await ev("__v.t0")) as number;

    const ff = Bun.spawn(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
      "-vf", `scale=${z.W}:${z.H}:in_range=full:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p10le`,
      "-c:v", "libx265", "-preset", "slow", "-crf", CRF, "-tag:v", "hvc1",
      "-x265-params", "log-level=error:keyint=120:bframes=4:colorprim=bt709:transfer=iec61966-2-1:colormatrix=bt709:range=limited",
      // tagged as sRGB, so Safari shows the same colours as the page itself
      "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-colorspace", "bt709", "-color_range", "tv",
      "-an", "-movflags", "+faststart", tmp,
      // the same frames again as 8-bit H.264 (High, level 5.1), for browsers without an HEVC decoder
      "-vf", `scale=${z.W}:${z.H}:in_range=full:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd,format=yuv420p`,
      "-c:v", "libx264", "-preset", "slow", "-crf", CRF264, "-profile:v", "high", "-level:v", "5.1", "-x264-params", "keyint=120",
      "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-colorspace", "bt709", "-color_range", "tv",
      "-an", "-movflags", "+faststart", tmp264], { stdin: "pipe", stderr: "inherit" });
    let k = 0;
    for (; k < 90 * FPS; k++) {
      // sampled mid-frame, so a cut is never more than half a frame off
      if (await ev(`__v.to(${t0 + ((k + 0.5) * 1000) / FPS})`)) break;
      const png = Buffer.from((await send("Page.captureScreenshot", { format: "png", optimizeForSpeed: true })).data!, "base64");
      ff.stdin.write(png);
      await ff.stdin.flush();
      if (process.env.SHOT && k % 30 === 0) await Bun.write(join(process.env.SHOT, `${name}-${String(k).padStart(4, "0")}.png`), png);
      if (k % 300 === 0) console.log(name, `${(k / FPS).toFixed(0)}s`);
    }
    await ff.stdin.end();
    if (await ff.exited) throw new Error("ffmpeg failed");
    await Bun.write(dest, Bun.file(tmp));
    await Bun.write(dest264, Bun.file(tmp264));
    const mb = (f: string) => (Bun.file(f).size / 1e6).toFixed(1);
    console.log(name, `${k} frames, ${mb(dest)} MB + ${mb(dest264)} MB →`, dest, dest264);
  } finally {
    ws?.close();
    ch.kill();
    await ch.exited;
    rmSync(prof, { recursive: true, force: true });
  }
}

for (const n of want) await render(n);
