/* ?perf debug switches, for measuring only (SAFARI-PERF.md step 0). Nothing ships disabled.
   ?perf               log long frames (>50ms) during the intro to the console
   ?perf=chalk         no chalk look at all (plain text over the plates)
   ?perf=nobake        live SVG chalk filter instead of the baked bitmaps (the old path, to compare)
   ?perf=plate-fx      no plate grade/ghost/leak/vignette/weave
   ?perf=film          no film overlay
   ?perf=hdr           no WebGPU HDR canvas (flashes fall back to the plain div)
   Combine with commas: ?perf=film,hdr */
export type PerfFlag = "chalk" | "nobake" | "plate-fx" | "film" | "hdr";

let flags: Set<string> | null = null;
function read() {
  if (flags) return flags;
  if (typeof location === "undefined") return new Set<string>();
  const q = new URLSearchParams(location.search).get("perf");
  flags = new Set(q === null ? [] : ["log", ...q.split(",").filter(Boolean)]);
  return flags;
}
export const perfOff = (f: PerfFlag) => read().has(f);
export const perfOn = () => read().has("log");

/* html classes for the CSS side (perf-no-chalk, perf-no-plate-fx, perf-no-film) */
export function applyPerfClasses() {
  const h = document.documentElement;
  (["chalk", "plate-fx", "film"] as const).forEach((f) => h.classList.toggle("perf-no-" + f, perfOff(f)));
}

/* long-frame logger: rAF gaps over 50ms, with a summary when stopped */
export function frameLogger() {
  if (!perfOn()) return () => {};
  let raf = 0, last = performance.now(), frames = 0;
  const long: number[] = [];
  const t0 = last;
  const f = (t: number) => {
    const d = t - last;
    if (d > 50) {
      long.push(Math.round(d));
      console.log(`[perf] long frame ${Math.round(d)}ms at ${((t - t0) / 1000).toFixed(2)}s`);
    }
    last = t;
    frames++;
    raf = requestAnimationFrame(f);
  };
  raf = requestAnimationFrame(f);
  return () => {
    cancelAnimationFrame(raf);
    const s = (performance.now() - t0) / 1000;
    console.log(`[perf] ${frames} frames in ${s.toFixed(1)}s (${(frames / s).toFixed(1)} fps), ${long.length} long: ${long.join(", ")}`);
  };
}
