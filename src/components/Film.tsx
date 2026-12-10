"use client";
import { useEffect, useRef } from "react";
import { perfOff } from "@/lib/perf";

/* Analog film overlay, built to be cheap:
   - grain: ONE pre-baked tile of sparse, soft, transparent specks (dark + light),
     normal blending, nudged around with transform only (GPU, no repaint)
   - dust, hairs, scratches, flicker, vignette: only while the intro is playing */

const TILE = 256;

function makeTile() {
  const c = document.createElement("canvas");
  c.width = c.height = TILE;
  const x = c.getContext("2d")!;
  const d = x.createImageData(TILE, TILE);
  for (let i = 0; i < d.data.length; i += 4) {
    const g = Math.random() + Math.random() + Math.random() - 1.5; // ~gaussian, -1.5..1.5
    const a = Math.abs(g);
    if (a < 0.55) continue; // most pixels stay clear: specks, not a wash
    const light = g > 0;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = light ? 255 : 20;
    d.data[i + 3] = Math.min(255, (a - 0.55) * (light ? 70 : 95));
  }
  x.putImageData(d, 0, 0);
  // soften a touch so it reads as silver grain, not pixels
  const c2 = document.createElement("canvas");
  c2.width = c2.height = TILE;
  const y = c2.getContext("2d")!;
  y.filter = "blur(0.35px)";
  y.drawImage(c, 0, 0);
  return c2.toDataURL("image/png");
}

export function Film() {
  const grain = useRef<HTMLDivElement>(null);
  const dust = useRef<HTMLCanvasElement>(null);
  const flick = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const g = grain.current!, cv = dust.current!, cx = cv.getContext("2d")!;
    g.style.backgroundImage = `url(${makeTile()})`;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || perfOff("film")) return;

    let raf = 0, last = 0, dirty = false;
    let scratch: { x: number; life: number; w: number; a: number } | null = null;
    const html = document.documentElement;
    const size = () => {
      cv.width = innerWidth;
      cv.height = innerHeight;
    };
    size();
    addEventListener("resize", size);

    const drawDust = () => {
      const W = cv.width, H = cv.height;
      if (dirty) cx.clearRect(0, 0, W, H);
      dirty = false;
      if (Math.random() < 0.4) {
        const n = 1 + ((Math.random() * 3) | 0);
        for (let i = 0; i < n; i++) {
          const r = 0.6 + Math.random() ** 2 * 2.4;
          cx.fillStyle = Math.random() < 0.65 ? `rgba(15,6,8,${0.4 + Math.random() * 0.4})` : `rgba(255,248,240,${0.3 + Math.random() * 0.4})`;
          cx.beginPath();
          cx.ellipse(Math.random() * W, Math.random() * H, r, r * (0.6 + Math.random() * 0.6), Math.random() * 3, 0, 6.3);
          cx.fill();
        }
        dirty = true;
      }
      if (Math.random() < 0.06) {
        const x0 = Math.random() * W, y0 = Math.random() * H, L = 25 + Math.random() * 70, a = Math.random() * 6.28;
        cx.strokeStyle = `rgba(15,6,8,${0.35 + Math.random() * 0.3})`;
        cx.lineWidth = 0.7 + Math.random() * 0.6;
        cx.beginPath();
        cx.moveTo(x0, y0);
        cx.bezierCurveTo(x0 + Math.cos(a) * L * 0.4 + 12, y0 + Math.sin(a) * L * 0.4 - 8, x0 + Math.cos(a + 0.6) * L * 0.8, y0 + Math.sin(a + 0.6) * L * 0.8, x0 + Math.cos(a + 0.3) * L, y0 + Math.sin(a + 0.3) * L);
        cx.stroke();
        dirty = true;
      }
      if (!scratch && Math.random() < 0.02) scratch = { x: Math.random() * W, life: 3 + ((Math.random() * 6) | 0), w: 0.7 + Math.random(), a: 0.1 + Math.random() * 0.14 };
      if (scratch) {
        scratch.x += (Math.random() - 0.5) * 3;
        cx.fillStyle = `rgba(255,250,245,${scratch.a})`;
        cx.fillRect(scratch.x, 0, scratch.w, H);
        dirty = true;
        if (--scratch.life <= 0) scratch = null;
      }
    };

    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (t - last < 83) return; // ~12fps, like grain on a projected print
      last = t;
      g.style.transform = `translate3d(${-((Math.random() * TILE) | 0)}px, ${-((Math.random() * TILE) | 0)}px, 0)`;
      if (html.classList.contains("lock")) {
        drawDust();
        if (flick.current) flick.current.style.opacity = String(Math.random() < 0.12 ? 0.04 + Math.random() * 0.05 : Math.random() * 0.015);
      } else if (dirty) {
        cx.clearRect(0, 0, cv.width, cv.height);
        dirty = false;
      }
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", size);
    };
  }, []);

  return (
    <>
      <div className="film-grain-clip" aria-hidden="true">
        <div className="film-grain" ref={grain} />
      </div>
      <canvas className="film-dust" ref={dust} aria-hidden="true" />
      <div className="film-flick" ref={flick} aria-hidden="true" />
      <div className="film-vig" aria-hidden="true" />
    </>
  );
}
