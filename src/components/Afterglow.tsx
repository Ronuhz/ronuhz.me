"use client";
import { useEffect, useRef } from "react";
import { music } from "@/lib/music";
import { Hdr, hdrFlash, hdrOff, initHdr } from "@/lib/hdr";

const FLASH_MS = 150;
// Two different colours so every screen sees the alternation. The orange beat is also pushed
// into HDR headroom where the display has it. Orange is saturated (one channel dominant), so on
// SDR the boost clips back to plain orange instead of washing out to white.
const SOFT = "#ffc4e6"; // light pink, plain
const HOT = "#ff4a1c"; // blood orange, HDR-boosted
const HOT_BOOST = 3;

/* After the intro lands on the site, the pink background keeps pulsing with the groove:
   light pink, orange (+HDR), light pink, orange... First scroll fades it all out. */
export function Afterglow() {
  const plain = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!music.looping) return;
    let alive = true;
    let hdr: Hdr | null = null;
    const ts: ReturnType<typeof setTimeout>[] = [];
    const later = (fn: () => void, ms: number) => ts.push(setTimeout(fn, ms));
    if (canvas.current) initHdr(canvas.current).then((c) => alive && (hdr = c));

    music.onPulse = (k, ms) =>
      later(() => {
        if (!alive) return;
        const hot = k % 2 === 1;
        const h = hdr;
        if (hot && h) {
          hdrFlash(h, HOT, HOT_BOOST);
          later(() => hdrOff(h), FLASH_MS);
          return;
        }
        const el = plain.current;
        if (!el) return;
        el.style.background = hot ? HOT : SOFT;
        el.style.opacity = "1";
        later(() => (el.style.opacity = "0"), FLASH_MS);
      }, ms);

    const stop = () => {
      if (!alive) return;
      alive = false;
      music.onPulse = undefined;
      music.fadeOut(1.6);
      if (plain.current) plain.current.style.opacity = "0";
      if (hdr) hdrOff(hdr);
      off();
    };
    const onScroll = () => scrollY > 8 && stop();
    const evs = ["wheel", "touchmove"] as const;
    const off = () => {
      removeEventListener("scroll", onScroll);
      evs.forEach((e) => removeEventListener(e, stop));
    };
    addEventListener("scroll", onScroll, { passive: true });
    evs.forEach((e) => addEventListener(e, stop, { passive: true }));

    return () => {
      alive = false;
      music.onPulse = undefined;
      ts.forEach(clearTimeout);
      off();
    };
  }, []);

  return (
    <>
      <div className="afterglow" ref={plain} aria-hidden="true" />
      <canvas className="afterglow hdr" ref={canvas} aria-hidden="true" />
    </>
  );
}
