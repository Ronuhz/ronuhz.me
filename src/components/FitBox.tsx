"use client";
import { CSSProperties, ReactNode, useLayoutEffect, useRef } from "react";

/* Stretched poster type: every line's span is sized to fill the box width,
   then stretched vertically (scaleY) to fill the available height. */
export interface FitOpts {
  fill?: boolean; // fill width first, then stretch to height (clamped 1..max)
  cap?: boolean; // with fill: never taller than its share of the height
  max?: number;
  scale?: number; // non-fill: fixed vertical stretch
  rows?: number; // pretend there are this many rows when sharing height
  w?: number; // width fraction
  hv?: number; // height as a fraction of the viewport (else box height)
  wide?: boolean; // poster wall: height from rows, then stretch X to fill the width exactly
  maxSx?: number; // wide: cap the sideways stretch so 2-letter words stay letters, not slabs
  gap?: number; // extra space under each line, as a fraction of its height
  justify?: boolean; // poster: every line stretched to exactly the same width, the block fits the height
}

export function fit(box: HTMLElement, o: FitOpts = {}) {
  const lines = [...box.querySelectorAll<HTMLElement>(":scope > .ln")];
  if (!lines.length) return;
  const W = box.clientWidth;
  const H = o.hv ? innerHeight * o.hv : box.clientHeight;
  const n = o.rows || lines.length;
  const sc = o.scale || 1.35;
  // all writes, then all reads, then all writes: one forced layout instead of one per line
  const sps = lines.map((ln) => ln.firstElementChild as HTMLElement);
  for (const sp of sps) {
    sp.style.transform = "none";
    sp.style.fontSize = "100px";
  }
  const ws = sps.map((sp) => sp.offsetWidth || 1); // layout width, ignores ancestor transforms (e.g. a press animation)
  if (o.justify) {
    // pass 1: the size at which each line exactly fills the width
    const g = o.gap || 0;
    const fs = ws.map((w) => (100 * W) / w);
    const total = fs.reduce((a, f) => a + 0.86 * f * (1 + g), 0);
    // pass 2: stretch the block tall to fill the height (up to max); if it's too tall, shrink it instead
    let sy = Math.min(o.max || 1.6, H / total), k = 1;
    if (sy < 1) { k = sy; sy = 1; }
    lines.forEach((ln, i) => {
      const sp = ln.firstElementChild as HTMLElement;
      sp.style.fontSize = fs[i] * k + "px";
      sp.style.transform = `scaleY(${sy})`;
      ln.style.height = 0.86 * fs[i] * k * sy * (1 + g) + "px";
    });
    return;
  }
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i], sp = sps[i], w = ws[i];
    const fw = ((100 * W) / w) * (o.w || 1);
    let fs: number, s: number;
    if (o.wide) {
      s = sc;
      fs = H / n / (0.86 * s * (1 + (o.gap || 0)));
      const sx = Math.min(o.maxSx ?? Infinity, (W * (o.w || 1)) / ((w * fs) / 100));
      sp.style.fontSize = fs + "px";
      sp.style.transform = `scale(${sx}, ${s})`;
      ln.style.height = 0.86 * fs * s * (1 + (o.gap || 0)) + "px";
      continue;
    }
    if (o.fill) {
      fs = Math.min(fw, H / n / 0.86); // never taller than its share of the box
      s = Math.min(o.max || 3.4, Math.max(1, H / n / (0.86 * fs)));
    } else {
      s = sc;
      fs = Math.min(fw, H / n / (0.86 * s));
    }
    sp.style.fontSize = fs + "px";
    sp.style.transform = `scaleY(${s})`;
    ln.style.height = 0.86 * fs * s * (1 + (o.gap || 0)) + "px";
  }
}

export function FitBox({
  lines,
  opts = {},
  cls = "box",
  style,
  spanStyle,
  keep,
  extra,
}: {
  lines: string[];
  opts?: FitOpts;
  cls?: string;
  style?: CSSProperties;
  spanStyle?: CSSProperties;
  keep?: number;
  extra?: (k: number) => ReactNode; // rendered after each line's span (fit() only touches the span)
}) {
  const ref = useRef<HTMLDivElement>(null);
  const key = lines.join("|") + JSON.stringify(opts);
  useLayoutEffect(() => {
    const box = ref.current;
    if (!box) return;
    let lastW = -1;
    let lastH = -1;
    const run = (force = false) => {
      const w = box.clientWidth;
      const h = innerHeight;
      if (!force && w === lastW && h === lastH) return;
      lastW = w;
      lastH = h;
      fit(box, opts);
    };
    run(true);
    document.fonts?.ready.then(() => run(true));
    const ro = new ResizeObserver(() => run());
    ro.observe(box);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <div ref={ref} className={cls} style={style}>
      {lines.map((w, k) => (
        <div key={k} className={"ln" + (k === keep ? " keep" : "")} style={{ "--k": k } as CSSProperties}>
          <span style={spanStyle}>{w}</span>
          {extra?.(k)}
        </div>
      ))}
    </div>
  );
}
