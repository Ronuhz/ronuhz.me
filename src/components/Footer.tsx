"use client";
import { ReactNode, useEffect, useRef } from "react";
import { CONFIG } from "@/content";
import { FitBox } from "./FitBox";
import { sfx } from "@/lib/sfx";

const MAX = 340; // px of pull at full stretch
const SLACK = 260; // px of deliberate finger push past the end that's absorbed (×0.4) before anything stretches
const SETTLE = 350; // ms you have to have been resting at the bottom; momentum arriving there doesn't count
const atBottom = () => scrollY + innerHeight >= document.documentElement.scrollHeight - 2;

/* The footer is taffy on touch screens: keep dragging past the end of the page and the big name
   stretches upward (taller, thinner, hotter) against rubber-band resistance. Let go and it springs
   back with an overshoot squash and a wobble. Touch only: on desktop (wheel/trackpad) it stays put. */
export function Footer({ replayIcon, onReplay }: { replayIcon: ReactNode; onReplay: () => void }) {
  const foot = useRef<HTMLElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const year = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (year.current) year.current.textContent = String(new Date().getFullYear());
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let pull = 0, v = 0, raf = 0, held = false, touchY: number | null = null, touchPull = 0;
    let bottomSince = 0;
    // you have to *mean* it: arrive, settle, then push through some slack before it gives
    const settled = () => {
      if (!atBottom()) return (bottomSince = 0), false;
      if (!bottomSince) bottomSince = performance.now();
      return performance.now() - bottomSince > SETTLE;
    };
    const onScroll = () => {
      if (!atBottom()) bottomSince = 0;
    };
    const paint = () => {
      const el = mark.current, f = foot.current;
      if (!el || !f) return;
      const s = pull / MAX; // 0..1 while pulled, negative during the snap-back squash
      el.style.transform = `scale(${1 - s * 0.22}, ${1 + s * 1.5})`;
      el.style.setProperty("--heat", String(Math.max(0, s)));
      // the dark background grows up by exactly as much as the name does, so they stretch as one
      f.style.setProperty("--grow", el.offsetHeight * 1.5 * s + "px");
    };
    const spring = () => {
      cancelAnimationFrame(raf);
      const step = () => {
        v += -0.11 * pull; // stiffness
        v *= 0.8; // damping: ~2 visible wobbles
        pull += v;
        paint();
        if (Math.abs(pull) < 0.3 && Math.abs(v) < 0.3) {
          pull = v = 0;
          paint();
          return;
        }
        raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    const release = () => {
      held = false;
      if (pull > MAX * 0.25) sfx.blup(5, 0.18 + (pull / MAX) * 0.12);
      spring();
    };

    const onTouchStart = (e: TouchEvent) => {
      touchY = e.touches[0].clientY;
      touchPull = pull;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (touchY === null || !settled()) return;
      const d = touchY - e.touches[0].clientY - SLACK * 0.4; // finger moving up = scrolling further down
      if (d <= 0) return;
      held = true;
      pull = touchPull;
      v = 0;
      cancelAnimationFrame(raf);
      pull = Math.max(0, Math.min(MAX, touchPull + d * 0.6 * (1 - touchPull / MAX))); // absolute from finger, not added up per move
      paint();
    };
    const onTouchEnd = () => {
      touchY = null;
      if (held) release();
    };

    addEventListener("scroll", onScroll, { passive: true });
    addEventListener("touchstart", onTouchStart, { passive: true });
    addEventListener("touchmove", onTouchMove, { passive: true });
    addEventListener("touchend", onTouchEnd);
    addEventListener("touchcancel", onTouchEnd);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", onScroll);
      removeEventListener("touchstart", onTouchStart);
      removeEventListener("touchmove", onTouchMove);
      removeEventListener("touchend", onTouchEnd);
      removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  return (
    <footer className="foot" ref={foot}>
      <div className="foot-mark" ref={mark} aria-hidden="true">
        <FitBox lines={[CONFIG.name]} opts={{ wide: true, rows: 1, scale: 1 }} cls="box" />
      </div>
      <div className="foot-bar">
        <span>© <span ref={year} /> {CONFIG.fullName} · designed &amp; built by hand in cluj</span>
        <span className="foot-music">
          Intro music · <a href={CONFIG.introMusic.url} target="_blank" rel="noopener noreferrer">{CONFIG.introMusic.title} — {CONFIG.introMusic.artist}</a>
          <span className="foot-music-note">{CONFIG.introMusic.note}</span>
        </span>
        <button type="button" onClick={onReplay}>{replayIcon} replay intro</button>
      </div>
    </footer>
  );
}
