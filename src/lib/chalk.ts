/* Baked oil-pastel type for the Big phrases over the plates (SAFARI-PERF.md step 1).

   Live, the look is: pastel texture clipped to the text (hard-light over pink / multiply over ink),
   the #chalkN SVG filter over the whole box, a pink drop-shadow glow, and 3 "boil" variants that
   swap every 16th. WebKit runs that filter on the CPU on every repaint, so instead we render each
   line's 3 variants once (while the "ready?" gate is up) into bitmaps and just flip between them.

   The bake uses the same filter primitives (rendered through an SVG image so it works without
   canvas `ctx.filter`), in the same box coordinate space, so the noise lands where it did live.
   Until a phrase is baked (or after a resize, until it's re-baked) Big falls back to the live filter. */
import { fit, type FitOpts } from "@/components/FitBox";
import { perfOff } from "./perf";

export const bigOpts = (n: number): FitOpts => ({ wide: true, rows: n, scale: 1, gap: 0.04, maxSx: 2.4 });

/* the #chalkN filter body; Intro.tsx's ChalkDefs renders the same string for the live fallback */
export const chalkPrims = (seed: number) => `
<feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="2" seed="${seed}" result="w1"/>
<feDisplacementMap in="SourceGraphic" in2="w1" scale="14" xChannelSelector="R" yChannelSelector="G" result="g1"/>
<feTurbulence type="fractalNoise" baseFrequency="0.22" numOctaves="2" seed="${seed + 10}" result="w2"/>
<feDisplacementMap in="g1" in2="w2" scale="7" xChannelSelector="R" yChannelSelector="G" result="g2"/>
<feGaussianBlur in="g2" stdDeviation="2.2" result="soft"/>
<feTurbulence type="fractalNoise" baseFrequency="0.85 0.35" numOctaves="3" seed="${seed + 20}" result="grain"/>
<feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0" result="ga"/>
<feComposite in="soft" in2="ga" operator="arithmetic" k1="0" k2="1" k3="0.75" k4="-0.38" result="mix"/>
<feComponentTransfer in="mix" result="edge"><feFuncA type="linear" slope="7" intercept="-2.6"/></feComponentTransfer>
<feComposite in="g2" in2="edge" operator="in"/>`;

/* chalkstroke offsets (intro.css), one per boil variant; seeds are 1, 2, 3 */
const OFFS = [[0, 0], [211, 97], [433, 301]];
const TEX = "/visuals/pastel-tex.webp", TEX_SIZE = 700;
const GLOW = { color: "rgba(255, 70, 170, 0.45)", blur: 16 }; // --glow in intro.css

export interface Phrase { text: string; ink: boolean }
/* one line: where its bitmaps sit inside its .ln (CSS px), and the 3 boil variants */
export interface BakedLine { x: number; y: number; w: number; h: number; v: (HTMLImageElement | HTMLCanvasElement)[] }
interface Bake { vw: number; vh: number; lines: BakedLine[] }

const cache = new Map<string, Bake>();
const key = (text: string, ink: boolean) => (ink ? "i|" : "p|") + text;
let queue: Phrase[] = [];
let gen = 0, running = false, hooked = false;

/* a finished bake for this phrase at the current viewport, or undefined (use the live filter) */
export function getChalk(text: string, ink: boolean) {
  if (perfOff("nobake") || perfOff("chalk")) return undefined;
  const b = cache.get(key(text, ink));
  return b && b.vw === innerWidth && b.vh === innerHeight ? b : undefined;
}

/* bake these phrases in order (first to appear first); safe to call repeatedly */
export async function bakeChalk(phrases: Phrase[]) {
  if (perfOff("nobake") || perfOff("chalk") || typeof document === "undefined") return;
  queue = phrases;
  if (!hooked) {
    hooked = true;
    let t: ReturnType<typeof setTimeout>;
    addEventListener("resize", () => {
      clearTimeout(t);
      t = setTimeout(() => {
        gen++;
        cache.clear();
        run();
      }, 400);
    });
  }
  await run();
}

const idle = () => new Promise<void>((r) => setTimeout(r, 0));
const cv = (w: number, h: number) => Object.assign(document.createElement("canvas"), { width: w, height: h });

async function run() {
  if (running) return;
  running = true;
  const g = gen;
  try {
    const tex = new Image();
    tex.src = TEX;
    await Promise.all([tex.decode(), document.fonts?.ready]);
    for (const p of queue) {
      if (g !== gen) break;
      if (getChalk(p.text, p.ink)) continue;
      const b = await bakePhrase(p, tex, () => g !== gen);
      if (b && g === gen) cache.set(key(p.text, p.ink), b);
    }
  } catch (e) {
    console.warn("chalk bake failed, using the live filter", e);
  } finally {
    running = false;
  }
  if (g !== gen) run(); // a resize landed mid-bake: start over at the new size
}

/* lay the phrase out exactly like Big does (same classes, same fit()), offscreen, and measure it */
function measure(p: Phrase) {
  const words = p.text.split(" ");
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;visibility:hidden;pointer-events:none;z-index:-1;overflow:hidden;contain:strict";
  const txt = document.createElement("div"), bw = document.createElement("div"), box = document.createElement("div");
  txt.className = "plate-txt";
  bw.className = "bigw";
  box.className = "bigfill ptype" + (p.ink ? " ink" : "");
  for (const w of words) {
    const ln = document.createElement("div"), sp = document.createElement("span");
    ln.className = "ln";
    sp.textContent = w;
    ln.appendChild(sp);
    box.appendChild(ln);
  }
  bw.appendChild(box);
  txt.appendChild(bw);
  host.appendChild(txt);
  document.body.appendChild(host);
  fit(box, bigOpts(words.length));
  const vw = innerWidth, vh = innerHeight;
  const lines = [...box.children].map((ln) => {
    const el = ln as HTMLElement, sp = el.firstElementChild as HTMLElement, cs = getComputedStyle(sp);
    const m = new DOMMatrix(cs.transform === "none" ? undefined : cs.transform);
    // .ln is transformed (the reveal scale), which makes it the span's offsetParent in Chrome/WebKit
    const inLn = sp.offsetParent === el;
    return {
      lnX: el.offsetLeft, lnY: el.offsetTop,
      x: sp.offsetLeft + (inLn ? el.offsetLeft : 0), y: sp.offsetTop + (inLn ? el.offsetTop : 0), w: sp.offsetWidth, h: sp.offsetHeight, sx: m.a, sy: m.d,
      text: (sp.textContent || "").toUpperCase(),
      font: `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`,
      color: cs.color,
    };
  });
  host.remove();
  return { vw, vh, lines };
}

async function bakePhrase(p: Phrase, tex: HTMLImageElement, stale: () => boolean): Promise<Bake | undefined> {
  const { vw, vh, lines } = measure(p);
  const S = Math.min(devicePixelRatio || 1, 2); // chalk edges are rough anyway; 2x keeps memory sane on 3x phones
  const pad = p.ink ? 20 : 20 + GLOW.blur * 2;
  const out: BakedLine[] = [];
  for (const L of lines) {
    // span transform is scale(sx, sy) about its top centre (transform-origin: 50% 0)
    const tw = L.w * L.sx, th = L.h * L.sy, tx = L.x + L.w / 2 - tw / 2, ty = L.y;
    const R = { x: Math.floor(tx - pad), y: Math.floor(ty - pad), w: Math.ceil(tw + 2 * pad), h: Math.ceil(th + 2 * pad) };
    const W = Math.ceil(R.w * S), H = Math.ceil(R.h * S);
    const v: BakedLine["v"] = [];
    for (let i = 0; i < 3; i++) {
      if (stale()) return;
      // 1 · pastel-textured text, in box coordinates (scaled by S)
      const a = cv(W, H), x = a.getContext("2d")!;
      x.setTransform(S, 0, 0, S, -R.x * S, -R.y * S);
      x.translate(L.x + L.w / 2, L.y);
      x.scale(L.sx, L.sy);
      x.translate(-L.w / 2, 0);
      x.font = L.font;
      const mt = x.measureText(L.text);
      const asc = mt.fontBoundingBoxAscent, desc = mt.fontBoundingBoxDescent;
      const base = (L.h - (asc + desc)) / 2 + asc; // inline-block, one line box: half-leading above
      x.fillStyle = L.color;
      x.fillText(L.text, 0, base);
      const pat = x.createPattern(tex, "repeat")!;
      pat.setTransform(new DOMMatrix().translate(OFFS[i][0], OFFS[i][1]).scale(TEX_SIZE / tex.naturalWidth));
      x.globalCompositeOperation = p.ink ? "multiply" : "hard-light";
      x.fillStyle = pat;
      x.fillRect(0, 0, L.w, L.h);
      x.globalCompositeOperation = "destination-in";
      x.fillStyle = "#000";
      x.fillText(L.text, 0, base);
      // 2 · the chalk filter, through an SVG image (Safari has no canvas ctx.filter)
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${R.x} ${R.y} ${W / S} ${H / S}">` +
        `<filter id="c" filterUnits="userSpaceOnUse" x="${R.x}" y="${R.y}" width="${W / S}" height="${H / S}" color-interpolation-filters="sRGB">${chalkPrims(i + 1)}</filter>` +
        `<image href="${a.toDataURL("image/png")}" x="${R.x}" y="${R.y}" width="${W / S}" height="${H / S}" preserveAspectRatio="none" filter="url(#c)"/></svg>`;
      const su = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      const si = new Image();
      si.src = su;
      await si.decode();
      if (stale()) return URL.revokeObjectURL(su), undefined;
      // 3 · rasterise, with the glow baked in
      const f = cv(W, H), fx = f.getContext("2d")!;
      if (!p.ink) {
        fx.shadowColor = GLOW.color;
        fx.shadowBlur = GLOW.blur * S;
      }
      fx.drawImage(si, 0, 0, W, H);
      URL.revokeObjectURL(su);
      v.push(await toImage(f));
      await idle();
    }
    out.push({ x: R.x - L.lnX, y: R.y - L.lnY, w: W / S, h: H / S, v });
  }
  return { vw, vh, lines: out };
}

/* a decoded <img> (doesn't count against Safari's canvas memory cap); the canvas itself if it can't be exported */
async function toImage(c: HTMLCanvasElement): Promise<HTMLImageElement | HTMLCanvasElement> {
  try {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    if (!blob) return c;
    const img = new Image();
    img.src = URL.createObjectURL(blob);
    await img.decode();
    c.width = c.height = 0; // free the backing store
    return img;
  } catch {
    return c;
  }
}
