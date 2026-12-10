"use client";
import { useEffect } from "react";
import { getSvgPath } from "figma-squircle";

/* iOS-style continuous corners. Any element with [data-sq] gets a clip-path squircle
   built from its own CSS border-radius, kept in sync with its size. */
const SMOOTH = 0.6;

function apply(el: HTMLElement) {
  const w = el.offsetWidth, h = el.offsetHeight;
  if (!w || !h) return;
  const cs = getComputedStyle(el);
  const r = parseFloat(cs.borderTopLeftRadius) || 0;
  const key = `${w}x${h}r${r}`;
  if (el.dataset.sqk === key) return;
  el.dataset.sqk = key;
  const half = Math.min(w, h) / 2;
  // a radius of half the height leaves no straight edge to blend into, so the "squircle"
  // degrades into plain semicircles. Capsules get a slightly smaller radius with full
  // smoothing instead: that's what makes iOS capsules read as continuous.
  const capsule = r >= half * 0.95;
  const cornerRadius = capsule ? half * 0.86 : Math.min(r, half);
  const cornerSmoothing = capsule ? 1 : SMOOTH;
  el.style.clipPath = `path('${getSvgPath({ width: w, height: h, cornerRadius, cornerSmoothing, preserveSmoothing: true })}')`;
}

export function useSquircles() {
  useEffect(() => {
    const ro = new ResizeObserver((es) => es.forEach((e) => apply(e.target as HTMLElement)));
    const seen = new WeakSet<Element>();
    const scan = () =>
      document.querySelectorAll<HTMLElement>("[data-sq]").forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        ro.observe(el);
        apply(el);
      });
    scan();
    let t = 0;
    const mo = new MutationObserver(() => {
      cancelAnimationFrame(t);
      t = requestAnimationFrame(scan);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      ro.disconnect();
      mo.disconnect();
      cancelAnimationFrame(t);
    };
  }, []);
}
