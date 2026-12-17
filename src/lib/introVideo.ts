/* Safari plays the intro's picture as a video instead of rendering it live.
   WebKit paints filters, blends and clipped text on the CPU, so the live intro ran at ~20 fps there with
   long freezes. The videos are rendered in Chrome, frame by frame, by scripts/render-video.ts (picture only).
   Everything else is the same code in both: the music and foley, the flashes (so they stay HDR), the film
   grain and the buttons. Intro.tsx keeps the video locked to the music clock with syncVideo().
   If the video can't be used (failed download, odd window shape) the intro simply plays live.
     ?video=1 forces it in any browser that plays HEVC, ?video=0 turns it off */
import { LIVE_PREVIEW } from "./introPreview";
import { music } from "./music";

/* aspect ratio of each file in public/intro; keep in step with SIZES in scripts/render-video.ts */
const VARIANTS = [
  { src: "/intro/desktop.mp4", ar: 16 / 9 },
  { src: "/intro/tablet.mp4", ar: 3 / 4 },
  { src: "/intro/portrait.mp4", ar: 9 / 16 },
];
/* the video is stretched to fill the window, like the poster type is live; past this it'd look wrong */
const MAX_STRETCH = 1.3;

/* GestureEvent only exists in WebKit: Safari, and every browser on iOS */
const wanted = () => {
  const q = new URLSearchParams(location.search).get("video");
  if (!("requestVideoFrameCallback" in HTMLVideoElement.prototype)) return false; // needed to stay in sync
  return q === null ? "GestureEvent" in window : q !== "0";
};

/** the video for this window, or null to play live */
export function pickVideo(): string | null {
  if (LIVE_PREVIEW || !wanted()) return null;
  const ar = innerWidth / innerHeight, off = (v: { ar: number }) => Math.max(ar / v.ar, v.ar / ar);
  const best = VARIANTS.reduce((a, b) => (off(b) < off(a) ? b : a));
  return off(best) <= MAX_STRETCH ? best.src : null;
}

/* downloaded whole before it starts, so it can't buffer mid-song; kept for replays */
const loads = new Map<string, Promise<string>>();
export function loadVideo(src: string): Promise<string> {
  let p = loads.get(src);
  if (!p) {
    p = fetch(src).then(async (r) => {
      if (!r.ok) throw new Error(`${src}: ${r.status}`);
      return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: "video/mp4" }));
    });
    p.catch(() => loads.delete(src)); // a replay may try again
    loads.set(src, p);
  }
  return p;
}

/* resolves once the video can show its first frame */
export const videoReady = (v: HTMLVideoElement) =>
  new Promise<void>((res, rej) => {
    if (v.readyState >= 3) return res();
    v.addEventListener("canplay", () => res(), { once: true });
    v.addEventListener("error", () => rej(new Error("video error " + v.error?.code)), { once: true });
  });

/* Keep the picture on the music clock: start it on the first cut, then leave it alone. Both clocks run true,
   so it stays within a few ms by itself. Don't correct small drifts with playbackRate: every speed change
   stalls WebKit's player and throws the picture off by up to a second. Only a real stall gets a seek
   (median over a batch of presented frames, since single readings jitter). Returns stop(). */
const START_LEAD = 0.085; // s from play() to the first moving frame
const SEEK_LEAD = 0.1; // s a seek takes
const MAX_DRIFT = 0.09;
const BATCH = 15; // frames per measurement
export function syncVideo(v: HTMLVideoElement) {
  let raf = 0, cb = 0, quietUntil = 0, drift: number[] = [];
  const at = () => (music.introAt === null ? null : music.now() - music.introAt); // where the picture should be

  const start = () => {
    const t = at();
    if (t === null || t < -START_LEAD) raf = requestAnimationFrame(start);
    else v.play().catch((e) => console.warn("intro video didn't start", e));
  };
  start();

  const frame: VideoFrameRequestCallback = (now, m) => {
    cb = v.requestVideoFrameCallback(frame);
    const t = at();
    if (t === null || now < quietUntil) return;
    drift.push(t + (m.expectedDisplayTime - performance.now()) / 1000 - m.mediaTime); // + = the picture is behind
    if (drift.length < BATCH) return;
    const d = drift.sort((a, b) => a - b)[BATCH >> 1];
    drift = [];
    if (Math.abs(d) < MAX_DRIFT) return;
    v.currentTime = Math.min(v.duration, t + SEEK_LEAD);
    quietUntil = now + 1000;
  };
  cb = v.requestVideoFrameCallback(frame);

  // iOS pauses videos in hidden tabs while the song plays on
  const back = () => {
    const t = at();
    if (document.hidden || t === null || t < 0 || t >= v.duration) return;
    v.currentTime = t + SEEK_LEAD;
    drift = [];
    v.play().catch(() => {});
  };
  document.addEventListener("visibilitychange", back);
  return () => {
    cancelAnimationFrame(raf);
    v.cancelVideoFrameCallback(cb);
    document.removeEventListener("visibilitychange", back);
    v.pause();
  };
}
