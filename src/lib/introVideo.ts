/* The intro's picture plays as a video instead of rendering live, for performance: WebKit paints filters,
   blends and clipped text on the CPU, so the live intro ran at ~20 fps there with long freezes, and Chrome
   drops frames on the plates and chalk too. The videos are rendered in Chrome, frame by frame, by
   scripts/render-video.ts (picture only), in two encodings of the same frames:
     <name>.mp4       HEVC 10-bit, for WebKit (Safari, every iOS browser), which always decodes it in hardware
     <name>.h264.mp4  H.264, for every other browser: Chrome only plays HEVC with a hardware decoder, while
                      H.264 decodes in hardware almost everywhere and is the cheapest in software
   Everything else is the same code in both: the music and foley, the flashes (so they stay HDR), the film
   grain and the buttons. Intro.tsx keeps the video locked to the music clock with syncVideo().
   If the video can't be used (no decoder, failed download, odd window shape) the intro simply plays live.
     ?video=1 forces it, ?video=0 turns it off */
import { music } from "./music";

/* each file in public/intro: aspect ratio, and what the decoder check needs (size, bitrate of the .h264 file).
   Keep in step with SIZES in scripts/render-video.ts */
const VARIANTS = [
  { name: "desktop", ar: 16 / 9, w: 2560, h: 1440, bitrate: 3_700_000 },
  { name: "tablet", ar: 3 / 4, w: 1440, h: 1920, bitrate: 3_200_000 },
  { name: "portrait", ar: 9 / 16, w: 1080, h: 1920, bitrate: 2_500_000 },
];
type Variant = (typeof VARIANTS)[number];
/* the video is stretched to fill the window, like the poster type is live; past this it'd look wrong */
const MAX_STRETCH = 1.3;

const H264 = 'video/mp4; codecs="avc1.640033"'; // High profile, level 5.1

/* can this browser decode the H.264 file? (mediaCapabilities also knows about hardware support) */
async function decodes(v: Variant): Promise<boolean> {
  if (!document.createElement("video").canPlayType(H264)) return false;
  if (!navigator.mediaCapabilities) return true;
  try {
    const r = await navigator.mediaCapabilities.decodingInfo({
      type: "file",
      video: { contentType: H264, width: v.w, height: v.h, bitrate: v.bitrate, framerate: 60 },
    });
    return r.supported;
  } catch {
    return true; // couldn't ask; canPlayType already said yes
  }
}

/** the video for this window, or null to play live */
export async function pickVideo(): Promise<string | null> {
  if (!("requestVideoFrameCallback" in HTMLVideoElement.prototype)) return null; // needed to stay in sync
  const q = new URLSearchParams(location.search).get("video");
  if (q === "0") return null;
  const ar = innerWidth / innerHeight, off = (v: Variant) => Math.max(ar / v.ar, v.ar / ar);
  const best = VARIANTS.reduce((a, b) => (off(b) < off(a) ? b : a));
  if (off(best) > MAX_STRETCH) return null;
  // GestureEvent only exists in WebKit
  if ("GestureEvent" in window) return `/intro/${best.name}.mp4`;
  return q !== null || (await decodes(best)) ? `/intro/${best.name}.h264.mp4` : null;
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
