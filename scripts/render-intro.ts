/* Records the intro (gate → tap → … → the site visible) as real-time video + audio from Chrome's own tab
   capture, so the WebAudio score/foley and the music-clocked cuts come out exactly as a visitor sees them.
   Needs a production server running (bun run build && bun run start -p 3312) and ffmpeg.
     bun scripts/render-intro.ts                 desktop 1920×1080 + portrait 1080×1920
     bun scripts/render-intro.ts desktop         just one
   Output: ../renders/intro-<name>.mp4 (60fps H.264 + AAC). A Chrome window opens while it records; its
   sound is muted locally. The picture is the tab capture (VP9, cropped to the page); the sound is tapped
   straight out of WebAudio as lossless stereo (see TAP) and lined up with the cuts (measureLag).
     KEEP_RAW=1 …    keep the raw capture next to the mp4;  REENCODE=1 …  re-encode a kept raw, no recording
   The recording is uploaded to this script in 1 s chunks as it's made. One big POST at the end used to
   exceed Bun's 128 MB request limit (413, handler never runs) and the script would wait forever. */
import { mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const URL_ = process.env.URL ?? "http://localhost:3312/";
const OUT = join(import.meta.dir, "../../renders");
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const SIZES = {
  desktop: { w: 1920, h: 1080, dpr: 1, mobile: false },
  portrait: { w: 360, h: 640, dpr: 3, mobile: true }, // → 1080×1920
};
const want = (process.argv[2] ? [process.argv[2]] : Object.keys(SIZES)) as (keyof typeof SIZES)[];
for (const n of want) if (!(n in SIZES)) throw new Error(`unknown size "${n}" (use ${Object.keys(SIZES).join(" / ")})`);
mkdirSync(OUT, { recursive: true });

// tiny receiver for the recording: POST /<seq> per video chunk, POST /pcm?sr=… for the audio
let chunks: Uint8Array[] = [];
let pcm: { bytes: Uint8Array; sr: number; track: number | null } | null = null;
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const h = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
    if (req.method === "OPTIONS") return new Response(null, { headers: h });
    const u = new URL(req.url), body = new Uint8Array(await req.arrayBuffer());
    if (u.pathname === "/pcm") {
      const tr = u.searchParams.get("track");
      pcm = { bytes: body, sr: Number(u.searchParams.get("sr")), track: tr ? Number(tr) : null };
    }
    else chunks[Number(u.pathname.slice(1))] = body;
    return new Response("ok", { headers: h });
  },
});

/* The audio is NOT taken from the tab capture: Chrome hands that over as mono, voice-processed Opus, and it
   sounded squashed. Instead this runs in the page before its own code: everything that connects to an
   AudioContext's speakers is also wired into an AudioWorklet that copies the exact stereo float samples, each
   block stamped with its context time. The recorder maps those to "heard" time (getOutputTimestamp, which
   includes output latency, the same thing the intro schedules its visuals against) to line them up with the video. */
const TAP = `(() => {
  const conn = AudioNode.prototype.connect;
  const P = (window.__pcm = { on: false, blocks: [], ctx: null });
  const SRC = "registerProcessor('pcm-tap', class extends AudioWorkletProcessor { constructor() { super(); this.n = 0; this.L = new Float32Array(8192); this.R = new Float32Array(8192); this.t = 0; } process(i) { const c = i[0]; if (c && c.length) { if (!this.n) this.t = currentTime; this.L.set(c[0], this.n); this.R.set(c[1] || c[0], this.n); this.n += c[0].length; } else { if (!this.n) this.t = currentTime; this.n += 128; } if (this.n >= 8192) { this.port.postMessage({ t: this.t, L: this.L, R: this.R }); this.L = new Float32Array(8192); this.R = new Float32Array(8192); this.n = 0; } return true; } });";
  // remember when the reference track (the one long buffer) starts, so the recorder knows where every cue lands
  const st = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (when = 0, offset = 0, ...a) {
    if (this.buffer && this.buffer.duration > 20) P.track = { ctx: this.context, when: Math.max(when, this.context.currentTime), offset };
    return st.call(this, when, offset, ...a);
  };
  const url = URL.createObjectURL(new Blob([SRC], { type: "text/javascript" }));
  const taps = new WeakMap();
  AudioNode.prototype.connect = function (dest, ...a) {
    const r = conn.call(this, dest, ...a);
    if (dest instanceof AudioDestinationNode) {
      const ctx = this.context;
      let tp = taps.get(ctx);
      if (!tp) {
        tp = { srcs: [], node: null };
        taps.set(ctx, tp);
        ctx.audioWorklet.addModule(url).then(() => {
          const n = (tp.node = new AudioWorkletNode(ctx, "pcm-tap", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: "explicit" }));
          n.port.onmessage = (e) => { if (P.on && (!P.ctx || P.ctx === ctx)) { P.ctx = ctx; P.blocks.push(e.data); } };
          tp.srcs.forEach((s) => conn.call(s, n));
        });
      }
      if (tp.node) conn.call(this, tp.node); else tp.srcs.push(this);
    }
    return r;
  };
})();`;

const timeout = <T>(p: Promise<T>, ms: number, what: string) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`timed out after ${ms / 1000}s: ${what}`)), ms))]);

async function render(name: keyof typeof SIZES) {
  const sz = SIZES[name];
  const prof = join(import.meta.dir, `../.render-chrome-${name}`);
  rmSync(prof, { recursive: true, force: true }); // a profile left by a killed run can hand off to a stale Chrome
  const port = 9400 + Math.floor(Math.random() * 400);
  const ch = Bun.spawn([
    CHROME, `--remote-debugging-port=${port}`, `--user-data-dir=${prof}`, "--no-first-run", "--no-default-browser-check",
    "--autoplay-policy=no-user-gesture-required", "--auto-accept-this-tab-capture", "--force-color-profile=srgb",
    // keep timers/rAF running even if the window is covered or loses focus
    "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
    `--window-size=${Math.min(sz.w, 1600)},${Math.min(sz.h, 1000) + 120}`, "about:blank",
  ], { stdout: "ignore", stderr: "ignore" });
  let ws: WebSocket | undefined;
  try {
    let tabs: { type: string; webSocketDebuggerUrl: string }[] = [];
    for (let i = 0; i < 100 && !tabs.length; i++) {
      try { tabs = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t: { type: string }) => t.type === "page"); } catch {}
      if (!tabs.length) await Bun.sleep(100);
    }
    if (!tabs.length) throw new Error("Chrome didn't come up (is another Chrome using this profile?)");
    const sock = (ws = new WebSocket(tabs[0].webSocketDebuggerUrl));
    await timeout(new Promise((r) => (sock.onopen = r)), 10e3, "devtools connect");
    let id = 0;
    type Res = { result?: { result?: { value?: unknown }; exceptionDetails?: { exception?: { description?: string }; text?: string } } };
    const pend = new Map<number, (v: Res) => void>();
    sock.onmessage = (e) => { const m = JSON.parse(e.data as string); if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id); } };
    const send = (method: string, params: object = {}, ms = 30e3) =>
      timeout(new Promise<Res>((r) => { const i = ++id; pend.set(i, r); sock.send(JSON.stringify({ id: i, method, params })); }), ms, method);
    const ev = async (expression: string, { userGesture = false, ms = 30e3 } = {}) => {
      const r = (await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture }, ms)).result;
      if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r?.result?.value;
    };

    await send("Emulation.setDeviceMetricsOverride", { width: sz.w, height: sz.h, deviceScaleFactor: sz.dpr, mobile: sz.mobile });
    if (sz.mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true });
    await send("Page.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: TAP });
    await send("Page.navigate", { url: URL_ });
    let gate = false;
    for (let i = 0; i < 200 && !(gate = !!(await ev("!!document.querySelector('#intro .gate')"))); i++) await Bun.sleep(100);
    if (!gate) throw new Error(`no intro gate at ${URL_} after 20s (is the server running?)`);
    await Bun.sleep(4000); // gate: plates decode, chalk bakes
    // never record the Next.js dev badge (bottom left), even when recording a dev server
    await ev(`document.head.append(Object.assign(document.createElement("style"), { textContent: "nextjs-portal{display:none!important}" }))`);

    chunks = [];
    pcm = null;
    const started = await ev(`(async () => {
      const s = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60 }, audio: { suppressLocalAudioPlayback: true }, preferCurrentTab: true, selfBrowserSurface: "include", systemAudio: "include" });
      // the tab capture is the whole window surface (the emulated viewport sits in its top-left corner);
      // crop it to the page so the video is exactly the viewport
      if (window.CropTarget) await s.getVideoTracks()[0].cropTo(await CropTarget.fromElement(document.documentElement));
      const mime = ["video/webm;codecs=vp9,opus", "video/webm", "video/mp4;codecs=avc1.640033,mp4a.40.2"].find((m) => MediaRecorder.isTypeSupported(m));
      // video only (the audio comes from the tap); the captured audio track stays live only so the window stays
      // silent on your speakers (suppressLocalAudioPlayback)
      const rec = new MediaRecorder(new MediaStream(s.getVideoTracks()), { mimeType: mime, videoBitsPerSecond: 40e6 });
      const ups = [];
      let seq = 0;
      rec.ondataavailable = (e) => {
        if (!e.data.size) return;
        ups.push(fetch("http://localhost:${server.port}/" + seq++, { method: "POST", body: e.data })
          .then((r) => { if (!r.ok) throw new Error("upload " + r.status); }));
      };
      const P = window.__pcm;
      // send the tapped audio, trimmed/padded so sample 0 is heard exactly when the video starts
      const sendPcm = async () => {
        P.on = false;
        if (!P.ctx || !P.blocks.length) throw new Error("no audio was tapped");
        const ctx = P.ctx, sr = ctx.sampleRate, ts = ctx.getOutputTimestamp();
        const heard = (t) => ts.performanceTime + (t - ts.contextTime) * 1000; // ctx time → performance.now() it's heard at
        const total = Math.round(((heard(P.blocks.at(-1).t) - window.__p0) / 1000) * sr) + 8192;
        const out = new Float32Array(Math.max(0, total) * 2);
        for (const b of P.blocks) {
          const at = Math.round(((heard(b.t) - window.__p0) / 1000) * sr);
          for (let i = 0; i < b.L.length; i++) { const k = at + i; if (k >= 0 && k < total) { out[2 * k] = b.L[i]; out[2 * k + 1] = b.R[i]; } }
        }
        // recording time at which track time 0 is heard (null when the procedural score played instead)
        const tr = P.track && P.track.ctx === ctx ? (heard(P.track.when) - window.__p0) / 1000 - P.track.offset : "";
        const r = await fetch("http://localhost:${server.port}/pcm?sr=" + sr + "&track=" + tr, { method: "POST", body: out });
        if (!r.ok) throw new Error("pcm upload " + r.status);
      };
      window.__stop = () => new Promise((res, rej) => {
        rec.onstop = async () => { s.getTracks().forEach((t) => t.stop()); try { await Promise.all(ups); res(seq); } catch (e) { rej(e); } };
        sendPcm().then(() => rec.stop(), rej);
      });
      P.on = true;
      window.__p0 = performance.now();
      rec.start(1000);
      return mime + " + tapped WebAudio (lossless stereo)";
    })()`, { userGesture: true });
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
    let i = 0;
    for (; i < 1200 && (await ev("!!document.getElementById('intro')")); i++) await Bun.sleep(100);
    if (i === 1200) console.warn(name, "intro still up after 2 min, stopping anyway");
    await Bun.sleep(1000);
    const n = (await ev("window.__stop()", { ms: 120e3 })) as number;
    const got = chunks.slice(0, n);
    if (got.length !== n || got.some((c) => !c)) throw new Error(`only received ${got.filter(Boolean).length}/${n} chunks`);
    const raw = join(OUT, `.intro-${name}.raw`);
    writeFileSync(raw, Buffer.concat(got));
    if (!pcm) throw new Error("no audio received");
    const { bytes, sr, track } = pcm as { bytes: Uint8Array; sr: number; track: number | null };
    writeFileSync(raw + ".pcm", bytes);
    writeFileSync(raw + ".sr", JSON.stringify({ sr, track }));
    console.log(name, `recorded ${n}s, ${(got.reduce((a, c) => a + c.length, 0) / 1e6).toFixed(0)} MB`);
    return raw;
  } finally {
    ws?.close();
    ch.kill();
    await ch.exited;
    rmSync(prof, { recursive: true, force: true });
  }
}

/* The picture reaches the recording later than the sound (render + capture latency, ~75 ms here). The tap
   knows exactly when the reference track was heard, so every frame cut has a known target time in the
   recording (ref-map.json cues); find the real cuts in the video (absolute timestamps, 10 ms bins) and return
   the median (picture − target) in ms. + = picture late → delay the audio by that much. */
function measureLag(raw: string, track: number | null) {
  if (track == null) return 0; // procedural score: no exact reference
  const cues: number[] = JSON.parse(readFileSync(join(import.meta.dir, "../public/_local/ref-map.json"), "utf8")).cues;
  const W = 32, H = 56;
  const ff = Bun.spawnSync(["ffmpeg", "-v", "error", "-i", raw, "-vf", `fps=100:start_time=0,scale=${W}:${H},format=gray`, "-f", "rawvideo", "-"], { maxBuffer: 1 << 30 });
  const px = ff.stdout, n = px.length / (W * H);
  const diff = (i: number) => { let d = 0; for (let k = 0; k < W * H; k++) d += Math.abs(px[i * W * H + k] - px[(i - 1) * W * H + k]); return d / (W * H); };
  const errs: number[] = [];
  for (const c of cues) {
    const i0 = Math.round((track + c) * 100);
    let best = 0, at = 0;
    for (let i = i0 - 15; i <= i0 + 15; i++) if (i > 0 && i < n) { const d = diff(i); if (d > best) { best = d; at = i; } }
    if (best > 8) errs.push((at - i0) * 10);
  }
  if (errs.length < 8) return 0;
  errs.sort((x, y) => x - y);
  return errs[errs.length >> 1];
}

let failed = false;
for (const name of want) {
  const sz = SIZES[name];
  let raw: string;
  try {
    const kept = join(OUT, `.intro-${name}.raw`);
    raw = process.env.REENCODE && (await Bun.file(kept + ".pcm").exists()) ? kept : await render(name);
  } catch (e) {
    console.error(name, "failed:", e instanceof Error ? e.message : e);
    failed = true;
    continue;
  }
  const mp4 = join(OUT, `intro-${name}.mp4`);
  const vf = `scale=${sz.w * sz.dpr}:${sz.h * sz.dpr}:flags=lanczos,fps=60`;
  const meta = JSON.parse(readFileSync(raw + ".sr", "utf8")) as { sr: number; track: number | null }, sr = String(meta.sr);
  const lag = measureLag(raw, meta.track);
  console.log(name, `picture ${lag >= 0 ? "behind" : "ahead of"} the sound by ${Math.abs(lag)} ms, audio shifted to match`);
  // picture late → delay the sound; picture early → skip the sound's first ms
  const shift = lag < 0 ? ["-ss", String(-lag / 1000)] : [];
  const af = (lag > 0 ? `adelay=${lag}:all=1,` : "") + "alimiter=limit=0.95:attack=2:release=60:level=false,aresample=48000";
  const ff = Bun.spawnSync(["ffmpeg", "-y", "-loglevel", "error", "-i", raw, ...shift, "-f", "f32le", "-ar", sr, "-ac", "2", "-i", raw + ".pcm",
    "-map", "0:v", "-map", "1:a", "-vf", vf, "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p",
    "-af", af, "-c:a", "aac", "-b:a", "320k", "-shortest", "-movflags", "+faststart", mp4]);
  if (ff.exitCode) { console.error(name, "ffmpeg failed:", ff.stderr.toString()); failed = true; continue; }
  if (!process.env.KEEP_RAW) for (const f of [raw, raw + ".pcm", raw + ".sr"]) rmSync(f, { force: true });
  console.log(name, "→", mp4);
}
server.stop(true);
process.exit(failed ? 1 : 0);
