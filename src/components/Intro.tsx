"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Blups, buildFrames, Preload } from "./frames";
import { sfx } from "@/lib/sfx";
import { Cue, music, prefetchRefIfOn } from "@/lib/music";
import { Hdr, hdrFlash, hdrOff, initHdr } from "@/lib/hdr";
import { chalkPrims } from "@/lib/chalk";
import { applyPerfClasses, frameLogger, perfOff } from "@/lib/perf";
import { loadVideo, pickVideo, syncVideo, videoReady } from "@/lib/introVideo";

type Phase = "gate" | "playing" | "launching" | "fading";

export function Intro({ onDone }: { onDone: () => void }) {
  const frames = useMemo(() => buildFrames(), []);
  // cue k drives frame k+1 (frame 0 is the "are you ready?" gate)
  const cues = useMemo<Cue[]>(
    () => frames.slice(1).reduce<Cue[]>((a, f) => [...a, { start: a.length ? a[a.length - 1].start + a[a.length - 1].len : 0, len: f.s, sec: f.m, fx: f.fx }], []),
    [frames]
  );
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>("gate");
  const [muted, setMuted] = useState(sfx.muted);
  const root = useRef<HTMLDivElement>(null);
  const strobe = useRef<HTMLDivElement>(null);
  const hdrCanvas = useRef<HTMLCanvasElement>(null);
  const hdr = useRef<Hdr | null>(null);
  const ended = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));
  // when each cue is due (performance.now ms), so a timer that fires late after a stall can tell
  // that a later cue is already due and skip straight to it instead of rendering every frame between
  const cueDue = useRef<number[]>([]);
  const [idle, setIdle] = useState(false);
  const stopLog = useRef(() => {});
  // Safari: the picture is a pre-rendered video (lib/introVideo.ts). undefined until we know, null = live
  const [video, setVideo] = useState<string | null>();
  const [waiting, setWaiting] = useState(false); // tapped before the video finished downloading
  const vid = useRef<HTMLVideoElement>(null);
  const vidReady = useRef<Promise<boolean> | null>(null);
  const tapped = useRef(false);
  const stopSync = useRef(() => {});

  useLayoutEffect(() => {
    // depends on the browser and the window's shape, so it can't be known while rendering on the server
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVideo(pickVideo());
  }, []);
  useEffect(() => {
    const v = vid.current;
    if (!video || !v) return;
    const ready = loadVideo(video).then((u) => {
      v.src = u;
      return videoReady(v);
    });
    vidReady.current = ready.then(
      () => true,
      (e) => {
        console.warn("intro video unavailable, playing live", e);
        setVideo(null);
        return false;
      }
    );
  }, [video]);

  useEffect(() => sfx.subscribe(setMuted), []);

  useEffect(() => {
    const h = document.documentElement;
    h.classList.add("lock", "intro-cover");
    applyPerfClasses();
    root.current?.focus({ preventScroll: true });
    const ts = timers.current;
    music.fadeOut(0.4);
    prefetchRefIfOn(); // a replay kills the post-intro groove
    let alive = true;
    if (hdrCanvas.current && !perfOff("hdr")) initHdr(hdrCanvas.current).then((c) => alive && (hdr.current = c));
    return () => {
      alive = false;
      h.classList.remove("lock", "intro-cover");
      if (!music.looping) {
        music.stop();
        music.fadeOut(0.05);
      } // a launched intro hands its groove to Afterglow; don't kill it
      music.onCue = music.onEnd = music.onFlash = music.onBeat = undefined;
      ts.forEach(clearTimeout);
      stopSync.current();
    };
  }, []);

  const end = useCallback(
    (how: "launch" | "fade") => {
      if (ended.current) return;
      ended.current = true;
      stopSync.current();
      music.stop();
      stopLog.current();
      document.documentElement.classList.remove("intro-cover"); // the site paints again from the cut on
      if (how === "launch") {
        setPhase("launching");
        music.finale();
        music.loop(); // keeps a groove going under the site until the first scroll
        const el = strobe.current;
        if (el) {
          el.style.background = "#fff";
          el.style.opacity = "1";
        }
        later(onDone, 90);
      } else {
        music.fadeOut(0.1);
        setPhase("fading");
        later(onDone, 300);
      }
    },
    [onDone]
  );

  const start = useCallback(async () => {
    if (tapped.current) return;
    tapped.current = true;
    sfx.unlock(); // has to happen inside the tap
    if (vidReady.current) {
      const t = setTimeout(() => setWaiting(true), 120);
      const ok = await Promise.race([vidReady.current, new Promise<null>((r) => setTimeout(() => r(null), 12000))]);
      clearTimeout(t);
      setWaiting(false);
      if (ended.current) return; // skipped while it loaded
      if (ok && vid.current) stopSync.current = syncVideo(vid.current);
      else setVideo(null);
    }
    setPhase("playing");
    stopLog.current = frameLogger();
    music.onCue = (k, ms, at, stepDur) => {
      cueDue.current[k] = performance.now() + ms;
      later(() => {
        if (ended.current) return;
        const nx = cueDue.current[k + 1];
        if (nx !== undefined && nx <= performance.now()) return; // fired late; the next cue is already due
        // Commit the cut and its subdivision together, even after a slow paint.
        music.frameAt = at;
        music.stepDur = stepDur;
        setI(k + 1);
      }, ms);
    };
    music.onEnd = (ms) => later(() => end("launch"), ms);
    // bright strobes + background colour flips, scheduled on the music clock
    let lastFlash = -Infinity;
    music.onFlash = (color, ms, dur = 60, boost = 1) => {
      const due = performance.now() + ms;
      // Leave space for the type between hits, especially during the poster run.
      if (due - lastFlash < 210) return;
      lastFlash = due;
      later(() => {
        if (ended.current) return;
        if (performance.now() > due + dur) return; // its window passed during a stall: drop it, don't strobe a backlog
        const h = hdr.current;
        if (h && boost > 1) {
          // brighter-than-white flash on HDR displays
          hdrFlash(h, color, boost);
          later(() => hdrOff(h), dur);
          return;
        }
        const el = strobe.current;
        if (!el) return;
        el.style.background = color;
        el.style.opacity = boost > 1 ? "1" : "0.55";
        later(() => (el.style.opacity = "0"), dur);
      }, ms);
    };
    music.start(cues);
  }, [cues, end]);

  // the only tap that does anything is the one on the gate; after that the song drives every cut
  const advance = useCallback(() => {
    if (!ended.current && phase === "gate") start();
  }, [phase, start]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if ([" ", "Enter"].includes(e.key)) {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        advance();
      } else if (e.key === "Escape") end("fade");
      else if (e.key === "m") sfx.setMuted(!sfx.muted);
    };
    addEventListener("keydown", k);
    return () => removeEventListener("keydown", k);
  }, [advance, end]);

  // sound / skip hide while it plays; mouse movement or a tap brings them back for a moment
  useEffect(() => {
    if (phase !== "playing") return;
    let t: ReturnType<typeof setTimeout>;
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), 1800);
    };
    t = setTimeout(() => setIdle(true), 900);
    addEventListener("pointermove", wake);
    addEventListener("pointerdown", wake);
    return () => {
      clearTimeout(t);
      removeEventListener("pointermove", wake);
      removeEventListener("pointerdown", wake);
    };
  }, [phase]);

  const f = frames[i];
  const launching = phase === "launching";
  const filmed = !!video && i > 0; // the video has the picture; only the gate is drawn live

  return (
    <div
      id="intro"
      data-nosnippet="" // keeps "tap to continue" and the flash warning out of search results
      ref={root}
      className={phase === "fading" ? "gone" : launching ? "launching" : phase === "playing" && idle ? "idle" : ""}
      role="dialog"
      aria-modal="true"
      tabIndex={-1}
      aria-label="Intro: tap to start, escape to skip"
      onClick={(e) => {
        const t = e.target as HTMLElement;
        if (t.closest("[data-skip]")) return end("fade");
        if (t.closest(".chrome, .warn")) return;
        advance();
      }}
    >
      {video === null && <Preload />}
      {video === null && <ChalkDefs />}
      {video && <video ref={vid} className="film-video" muted playsInline preload="auto" disablePictureInPicture disableRemotePlayback aria-hidden="true" tabIndex={-1} />}
      {filmed && f.big && <Blups key={i} {...f.big} />}
      {!filmed && (
        <div id="stage" key={i} className={f.bg + (i > 0 ? " flash" : "") + (f.poster ? ` poster t${f.tint ?? 0}` : "") + (f.glitch ? " glitch" : "")}>
          {f.node}
        </div>
      )}
      {(waiting || (phase === "playing" && i === 0)) && <p className="sm vid-wait" role="status">loading…</p>}
      <div className="strobe" ref={strobe} aria-hidden="true" />
      <canvas className="strobe hdr" ref={hdrCanvas} aria-hidden="true" />
      <div className="chrome">
        <div className="cbtn">
          <button
            type="button"
            data-sq
            onClick={() => {
              sfx.unlock();
              sfx.setMuted(!muted);
            }}
          >
            {muted ? "sound off" : "sound on"}
          </button>
          {(phase !== "gate" || waiting) && (
            <button type="button" data-sq onClick={() => end("fade")}>
              skip intro
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* oil-pastel look for poster type laid over the drawn plates (baked to bitmaps during the gate by lib/chalk.ts). The letter fill is a pastel-stroke
   texture (intro.css). This filter roughens the edges: a broad hand wobble, a fine jagged pass, then
   a grain threshold on the softened edge so it breaks up like dry pastel. Three seeds = "boil". */
function ChalkDefs() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: "absolute" }}>
      <defs>
        {[1, 2, 3].map((seed) => (
          // same primitives the baker uses (lib/chalk.ts); this is the live fallback until a phrase is baked
          <filter key={seed} id={`chalk${seed}`} x="-5%" y="-5%" width="110%" height="110%" colorInterpolationFilters="sRGB" dangerouslySetInnerHTML={{ __html: chalkPrims(seed) }} />
        ))}
      </defs>
    </svg>
  );
}
