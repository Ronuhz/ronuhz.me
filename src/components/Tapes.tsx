"use client";
import { useEffect, useRef } from "react";
import { sfx } from "@/lib/sfx";

/* The crossing marquee tapes, but physical: grab one and it stretches like a rubber band, let go and
   it snaps back with a pluck; click one and it hops. Pull too far and it rips where it's most stretched; the halves hang from the sides
   and swing, then drop away, and a fresh tape unrolls in.

   Each tape is a Verlet rope pinned just past both edges of the band. The ribbon (dark/orange strip,
   the words, the glow) is rendered once into a texture from the real DOM tape's layout and drawn
   slice by slice along the rope, scrolling like the CSS marquee did. While it isn't touched it looks
   exactly like the CSS version. The DOM tapes stay underneath (hidden) for layout and a11y, and are
   the whole thing when the canvas can't run (reduced motion). */

const N = 64; // rope points per tape
const DT = 1 / 120;
const ITER = 14;
const GRAV = 2600; // px/s², torn pieces only (an intact tape is taut)
const RIP = 1.22; // stretch (length / rest) of one side of the grab where it tears
const HANG = 2.2; // s the torn halves hang from the sides before they drop
const CLICK = 6; // px of travel below which a press is a flick, not a pull
const UNROLL = 0.6; // s for a fresh tape to unroll

type P = { x: number; y: number; px: number; py: number; pin: { x: number; y: number } | null };
type Piece = { i0: number; pts: P[]; tornA: boolean; tornB: boolean };
interface Tape {
  el: HTMLElement;
  tex: HTMLCanvasElement | null; // 2D fallback: two rows side by side
  tile: HTMLCanvasElement | null; // WebGL: exactly one row, repeats seamlessly
  rowW: number;
  T: number; // thickness
  speed: number; // texture px/s (signed)
  scroll: number;
  flow: number; // 0..1 of the scroll speed: eases to a stop in your hand
  rest: number;
  a: { x: number; y: number };
  b: { x: number; y: number };
  pieces: Piece[];
  torn: boolean;
  hangUntil: number;
  respawnAt: number;
  unroll: number; // 0..1 drawn
  fromRight: boolean;
}

export function Tapes({ words }: { words: string[] }) {
  const band = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const host = band.current!, canvas = cv.current!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gl = createRibbonGL(canvas);
    const ctx = gl ? null : canvas.getContext("2d");
    if (!gl && !ctx) return;
    let tapes: Tape[] = [];
    let W = 0, H = 0, EXT = 0, S = 1, raf = 0, last = 0, acc = 0, visible = true, alive = true;
    let grab: { tape: Tape; piece: Piece; p: P; id: number; dx: number; dy: number; from: { x: number; y: number }; moved: boolean; mouse: boolean; creak: number } | null = null;
    let brush = { x: 0, y: 0 };
    let pointer = { x: 0, y: 0 };
    let dirty = { x0: 0, y0: 0, x1: 0, y1: 0 };

    /* ---------- build: measure the DOM tapes, render their textures, lay the ropes ---------- */
    const build = () => {
      host.classList.remove("live");
      W = host.clientWidth;
      const Hb = host.clientHeight;
      EXT = Math.round(innerHeight * 0.55);
      H = Hb + EXT + Math.round(innerHeight * 1.15); // torn halves hang and fall well below the band
      S = Math.min(devicePixelRatio || 1, gl ? 3 : 2);
      canvas.style.top = -EXT + "px";
      canvas.style.height = H + "px";
      canvas.width = Math.round(W * S);
      canvas.height = Math.round(H * S);
      dirty = { x0: 0, y0: 0, x1: W, y1: H };
      tapes = [...host.querySelectorAll<HTMLElement>(".tape")].map((el, k) => makeTape(el, k));
      gl?.setup(tapes);
      host.classList.add("live");
    };

    /* offset of el inside the tape (summed up the offsetParent chain: the animated .mq can be one) */
    const off = (el: HTMLElement, tape: HTMLElement) => {
      let x = 0, y = 0, e: HTMLElement | null = el;
      while (e && e !== tape) {
        x += e.offsetLeft;
        y += e.offsetTop;
        e = e.offsetParent as HTMLElement | null;
      }
      return { x, y };
    };

    const makeTape = (el: HTMLElement, k: number): Tape => {
      const cs = getComputedStyle(el);
      const T = el.offsetHeight;
      const row = el.querySelector<HTMLElement>(".mq-row")!;
      const rowW = row.offsetWidth;
      const spans = [...row.querySelectorAll<HTMLElement>(":scope > span")];
      const r0 = off(row, el).x;
      /* the tape's look (strip colour, words, stars, glow) painted from the DOM layout: cssW wide, the row
         drawn at each offset in reps (a glow crossing the edge wraps round), at `scale` device px per CSS px */
      const paint = (cssW: number, reps: number[], sx: number, sy: number) => {
        const c = document.createElement("canvas");
        c.width = Math.round(cssW * sx);
        c.height = Math.ceil(T * sy);
        const x = c.getContext("2d")!;
        x.scale(sx, sy);
        x.fillStyle = cs.backgroundColor;
        x.fillRect(0, 0, cssW, T);
        for (const rep of reps) {
          for (const sp of spans) {
            const ss = getComputedStyle(sp), star = sp.querySelector("i") as HTMLElement;
            const fs = parseFloat(ss.fontSize);
            x.font = `${ss.fontWeight} ${fs}px ${ss.fontFamily}`;
            x.fillStyle = ss.color;
            if (ss.textShadow && ss.textShadow !== "none") {
              const m = ss.textShadow.match(/(rgba?\([^)]*\)|#[0-9a-f]+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/i);
              if (m) {
                x.shadowColor = m[1];
                x.shadowBlur = parseFloat(m[4]) * Math.min(sx, sy); // shadowBlur ignores the transform
              }
            }
            const word = (sp.firstChild?.textContent || "").toUpperCase();
            const mt = x.measureText(word);
            const lh = fs; // line-height: 1
            const so = off(sp, el);
            const top = so.y + (sp.offsetHeight - lh) / 2;
            const base = top + (lh - (mt.fontBoundingBoxAscent + mt.fontBoundingBoxDescent)) / 2 + mt.fontBoundingBoxAscent;
            x.fillText(word, rep + so.x - r0 + parseFloat(ss.paddingLeft), base);
            if (star) {
              const is = getComputedStyle(star), sfs = parseFloat(is.fontSize);
              x.font = `${is.fontWeight} ${sfs}px ${ss.fontFamily}`;
              const st = x.measureText(star.textContent || "");
              const o = off(star, el);
              const sb = o.y + (star.offsetHeight - (st.fontBoundingBoxAscent + st.fontBoundingBoxDescent)) / 2 + st.fontBoundingBoxAscent;
              x.fillText(star.textContent || "", rep + o.x - r0, sb);
            }
            x.shadowColor = "transparent";
            x.shadowBlur = 0;
          }
        }
        return c;
      };
      let tex: HTMLCanvasElement | null = null, tile: HTMLCanvasElement | null = null;
      if (gl) {
        // one row, a whole number of device px wide so it repeats without a seam; capped to the GPU's texture size
        const ts = Math.min(S, gl.maxTex / rowW, 3);
        tile = paint(rowW, [-rowW, 0, rowW], Math.round(rowW * ts) / rowW, ts);
      } else tex = paint(2 * rowW + 8, [0, rowW], S, S);
      // geometry: the CSS tape rotates about its centre, so its bounding box is centred on it too
      const ang = (parseFloat(cs.rotate) || 0) * (Math.PI / 180);
      const hr = host.getBoundingClientRect(), er = el.getBoundingClientRect();
      const cx = er.left + er.width / 2 - hr.left, cy = er.top + er.height / 2 - hr.top + EXT;
      const L = el.offsetWidth;
      const a = { x: cx - (L / 2) * Math.cos(ang), y: cy - (L / 2) * Math.sin(ang) };
      const b = { x: cx + (L / 2) * Math.cos(ang), y: cy + (L / 2) * Math.sin(ang) };
      const rev = el.querySelector(".mq")?.classList.contains("rev");
      const t: Tape = {
        el, tex, tile, rowW, T, speed: rev ? -rowW / 40 : rowW / 32, scroll: 0, flow: 1, rest: L / (N - 1), a, b,
        pieces: [], torn: false, hangUntil: 0, respawnAt: 0, unroll: 1, fromRight: k % 2 === 1,
      };
      lay(t);
      return t;
    };

    const lay = (t: Tape) => {
      const pts: P[] = Array.from({ length: N }, (_, i) => {
        const f = i / (N - 1), x = t.a.x + (t.b.x - t.a.x) * f, y = t.a.y + (t.b.y - t.a.y) * f;
        return { x, y, px: x, py: y, pin: null };
      });
      pts[0].pin = { ...t.a };
      pts[N - 1].pin = { ...t.b };
      t.pieces = [{ i0: 0, pts, tornA: false, tornB: false }];
      t.torn = false;
    };

    /* ---------- physics ---------- */
    const step = (now: number) => {
      for (const t of tapes) {
        t.flow += ((grab?.tape === t ? 0 : 1) - t.flow) * Math.min(1, DT * 9);
        if (!t.torn) t.scroll += t.speed * t.flow * DT;
        if (t.unroll < 1) t.unroll = Math.min(1, t.unroll + DT / UNROLL);
        if (t.torn && now > t.hangUntil && grab?.tape !== t) for (const pc of t.pieces) for (const p of pc.pts) p.pin = null;
        const g = t.torn ? GRAV : 0, damp = t.torn ? 0.995 : 0.99;
        for (const pc of t.pieces)
          for (const p of pc.pts) {
            if (grab?.p === p) {
              p.px = p.x;
              p.py = p.y;
              p.x += (pointer.x - grab.dx - p.x) * 0.5;
              p.y += (pointer.y - grab.dy - p.y) * 0.5;
              continue;
            }
            if (p.pin) {
              p.x = p.px = p.pin.x;
              p.y = p.py = p.pin.y;
              continue;
            }
            const vx = (p.x - p.px) * damp, vy = (p.y - p.py) * damp;
            p.px = p.x;
            p.py = p.y;
            p.x += vx;
            p.y += vy + g * DT * DT;
          }
        for (let it = 0; it < ITER; it++)
          for (const pc of t.pieces) {
            const q = pc.pts;
            for (let i = 0; i < q.length - 1; i++) {
              const p1 = q[i], p2 = q[i + 1];
              const dx = p2.x - p1.x, dy = p2.y - p1.y, d = Math.hypot(dx, dy) || 1e-6;
              const f1 = p1.pin || grab?.p === p1 ? 0 : 1, f2 = p2.pin || grab?.p === p2 ? 0 : 1;
              if (!f1 && !f2) continue;
              const k = ((d - t.rest) / d) * (1 / (f1 + f2));
              p1.x += dx * k * f1;
              p1.y += dy * k * f1;
              p2.x -= dx * k * f2;
              p2.y -= dy * k * f2;
            }
          }
      }
      if (grab) maybeRip(grab.tape, grab.piece, now);
      // respawn once both halves are gone
      for (const t of tapes) {
        if (!t.torn || grab?.tape === t) continue;
        const gone = t.pieces.every((pc) => pc.pts.every((p) => p.y > H + t.T || p.x < -t.T * 3 || p.x > W + t.T * 3));
        if (gone && !t.respawnAt) t.respawnAt = now + 0.35;
        if (t.respawnAt && now > t.respawnAt) {
          t.respawnAt = 0;
          lay(t);
          t.unroll = 0;
          sfx.unroll();
        }
      }
    };

    /* stretch of the two sides of the grabbed point: rope length to the nearest pin / its rest length */
    const sides = (pc: Piece, gi: number, rest: number) => {
      const q = pc.pts, out: { r: number; lo: number; hi: number }[] = [];
      for (const dir of [-1, 1]) {
        let len = 0, i = gi, n = 0;
        while (i + dir >= 0 && i + dir < q.length) {
          len += Math.hypot(q[i + dir].x - q[i].x, q[i + dir].y - q[i].y);
          i += dir;
          n++;
          if (q[i].pin) break;
        }
        if (n && q[i].pin) out.push({ r: len / (n * rest), lo: Math.min(gi, i), hi: Math.max(gi, i) });
      }
      return out;
    };

    /* how hard a held tape is stretched: 0 slack .. 1 about to rip */
    const tension = (g: { tape: Tape; piece: Piece; p: P }) => {
      const s = sides(g.piece, g.piece.pts.indexOf(g.p), g.tape.rest);
      // a sideways pull of d stretches the tape by ~d², so the root follows the hand
      return Math.sqrt(Math.min(1, (Math.max(1, ...s.map((x) => x.r)) - 1) / (RIP - 1)));
    };

    /* push the tape sideways around one point; the wave runs out to both ends by itself */
    const flick = (pc: Piece, gi: number, v: number) => {
      pc.pts.forEach((p, i) => {
        if (!p.pin) p.py -= v * Math.exp(-((i - gi) ** 2) / 14);
      });
    };

    const maybeRip = (t: Tape, pc: Piece, now: number) => {
      const gi = pc.pts.indexOf(grab!.p);
      const s = sides(pc, gi, t.rest).filter((x) => x.r > RIP);
      if (!s.length) return;
      // tear at the most stretched segment on the tightest side
      const side = s.sort((a, b) => b.r - a.r)[0];
      let at = side.lo, worst = 0;
      for (let i = side.lo; i < side.hi; i++) {
        const d = Math.hypot(pc.pts[i + 1].x - pc.pts[i].x, pc.pts[i + 1].y - pc.pts[i].y);
        if (d > worst) {
          worst = d;
          at = i;
        }
      }
      const A: Piece = { i0: pc.i0, pts: pc.pts.slice(0, at + 1), tornA: pc.tornA, tornB: true };
      const B: Piece = { i0: pc.i0 + at + 1, pts: pc.pts.slice(at + 1), tornA: true, tornB: pc.tornB };
      t.pieces.splice(t.pieces.indexOf(pc), 1, ...[A, B].filter((x) => x.pts.length > 1));
      grab!.piece = A.pts.includes(grab!.p) ? A : B;
      t.torn = true;
      t.hangUntil = now + HANG;
      sfx.rip();
    };

    /* ---------- drawing ---------- */
    const draw = () => {
      if (gl) return gl.draw(tapes, W, H);
      draw2d(ctx!);
    };
    const draw2d = (ctx: CanvasRenderingContext2D) => {
      ctx.setTransform(S, 0, 0, S, 0, 0);
      ctx.clearRect(dirty.x0 - 2, dirty.y0 - 2, dirty.x1 - dirty.x0 + 4, dirty.y1 - dirty.y0 + 4);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const t of [...tapes].reverse()) {
        const shown = t.unroll * (N - 1);
        for (const pc of t.pieces) {
          const q = pc.pts;
          for (let i = 0; i < q.length - 1; i++) {
            const gi = pc.i0 + i; // index along the original tape (for the texture)
            if (t.unroll < 1 && (t.fromRight ? gi < N - 1 - shown : gi >= shown)) continue;
            const p1 = q[i], p2 = q[i + 1];
            const dx = p2.x - p1.x, dy = p2.y - p1.y, len = Math.hypot(dx, dy);
            if (len < 0.01) continue;
            const c = dx / len, s = dy / len;
            let sx = (gi * t.rest + t.scroll) % t.rowW;
            if (sx < 0) sx += t.rowW;
            ctx.setTransform(c * S, s * S, -s * S, c * S, p1.x * S, p1.y * S);
            const end = (pc.tornA && i === 0) || (pc.tornB && i === q.length - 2);
            if (end) {
              ctx.save();
              jag(ctx, len, t.T, pc.tornA && i === 0, pc.tornB && i === q.length - 2, gi);
              ctx.clip();
            }
            ctx.drawImage(t.tex!, sx * S, 0, t.rest * S, t.T * S, 0, -t.T / 2, len + 0.8, t.T);
            if (end) ctx.restore();
            x0 = Math.min(x0, p1.x, p2.x);
            x1 = Math.max(x1, p1.x, p2.x);
            y0 = Math.min(y0, p1.y, p2.y);
            y1 = Math.max(y1, p1.y, p2.y);
          }
        }
      }
      const m = Math.max(...tapes.map((t) => t.T), 0);
      dirty = { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
    };

    /* torn edge: a zigzag across the tape at the free end(s), in the segment's local coords */
    const jag = (ctx: CanvasRenderingContext2D, len: number, T: number, start: boolean, end: boolean, seed: number) => {
      const r = (k: number) => {
        const v = Math.sin((seed + 1) * 12.9898 + k * 78.233) * 43758.5453;
        return v - Math.floor(v);
      };
      const teeth = 7, h = T / teeth;
      ctx.beginPath();
      if (start) {
        ctx.moveTo(r(0) * 8, -T / 2);
        for (let k = 1; k <= teeth; k++) ctx.lineTo(r(k) * 10, -T / 2 + k * h);
      } else {
        ctx.moveTo(-1, -T / 2);
        ctx.lineTo(-1, T / 2);
      }
      if (end) for (let k = teeth; k >= 0; k--) ctx.lineTo(len + 1 - r(k + 20) * 10, -T / 2 + k * h);
      else {
        ctx.lineTo(len + 1, T / 2);
        ctx.lineTo(len + 1, -T / 2);
      }
      ctx.closePath();
    };

    /* ---------- loop ---------- */
    const frame = (ms: number) => {
      raf = 0;
      if (!alive || !visible) return;
      const now = ms / 1000;
      acc = Math.min(acc + (last ? now - last : DT), 0.1);
      last = now;
      while (acc >= DT) {
        step(now);
        acc -= DT;
      }
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      if (!raf && alive && visible) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    };

    /* ---------- pointer ---------- */
    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const hit = (pt: { x: number; y: number }) => {
      for (const t of tapes) {
        if (t.unroll < 1) continue;
        for (const pc of t.pieces) {
          const q = pc.pts;
          for (let i = 0; i < q.length - 1; i++) {
            const p1 = q[i], p2 = q[i + 1], dx = p2.x - p1.x, dy = p2.y - p1.y;
            const l2 = dx * dx + dy * dy || 1;
            const f = Math.max(0, Math.min(1, ((pt.x - p1.x) * dx + (pt.y - p1.y) * dy) / l2));
            if (Math.hypot(pt.x - (p1.x + dx * f), pt.y - (p1.y + dy * f)) < t.T / 2 + 4) {
              const j = f < 0.5 ? i : i + 1;
              return { tape: t, piece: pc, p: q[j], gi: j };
            }
          }
        }
      }
      return null;
    };
    const onDown = (e: PointerEvent) => {
      if (e.button > 0) return;
      const pt = local(e), h = hit(pt);
      if (!h) return;
      sfx.unlock();
      const mouse = e.pointerType === "mouse";
      if (mouse) sfx.pat(); // on touch this may still turn into a page scroll, so stay quiet until it's a pull
      if (h.p.pin) h.p.pin = null; // grabbing an end pulls it free of its pin
      // hold it where it was touched: the tape mustn't jump under the finger
      grab = { tape: h.tape, piece: h.piece, p: h.p, id: e.pointerId, dx: pt.x - h.p.x, dy: pt.y - h.p.y, from: pt, moved: false, mouse, creak: 0 };
      pointer = pt;
      host.setPointerCapture(e.pointerId);
      host.classList.add("grabbing");
      e.preventDefault();
      start();
    };
    const onMove = (e: PointerEvent) => {
      const pt = local(e);
      if (grab && e.pointerId === grab.id) {
        pointer = pt;
        if (!grab.moved && Math.hypot(pt.x - grab.from.x, pt.y - grab.from.y) > CLICK) {
          grab.moved = true;
          if (!grab.mouse) sfx.pat();
        }
        // it creaks as it tightens, a step at a time, higher the closer it is to ripping
        if (!grab.tape.torn) {
          const k = Math.floor(tension(grab) * 9);
          if (k > grab.creak) sfx.creak(k / 9);
          grab.creak = k;
        }
      } else if (e.pointerType === "mouse") {
        const h = hit(pt);
        host.classList.toggle("over", !!h);
        // brushing across an intact tape makes it shiver
        if (h && !h.tape.torn) flick(h.piece, h.gi, Math.max(-1.2, Math.min(1.2, (pt.y - brush.y) * 0.05)));
        brush = pt;
      }
    };
    const onUp = (e: PointerEvent) => {
      if (!grab || e.pointerId !== grab.id) return;
      const { tape, piece, p, dy, moved } = grab;
      // a cancelled touch became a page scroll: let go silently
      if (!tape.torn && e.type !== "pointercancel") {
        const gi = piece.pts.indexOf(p);
        if (!moved) flick(piece, gi, dy > 0 ? -5 : 5); // pressed above the middle: it dips, below: it hops
        // like a string: where you pluck it picks the note, how far you pulled picks the bite
        sfx.pluck(moved ? tension(grab) : 0, gi / (N - 1), tapes.indexOf(tape));
      }
      grab = null;
      host.classList.remove("grabbing");
      if (host.hasPointerCapture(e.pointerId)) host.releasePointerCapture(e.pointerId);
    };

    let rt: ReturnType<typeof setTimeout>;
    const onResize = () => {
      clearTimeout(rt);
      rt = setTimeout(() => alive && build(), 200);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      start();
    });

    document.fonts.ready.then(() => {
      if (!alive) return;
      build();
      io.observe(canvas);
      host.addEventListener("pointerdown", onDown);
      host.addEventListener("pointermove", onMove);
      host.addEventListener("pointerup", onUp);
      host.addEventListener("pointercancel", onUp);
      addEventListener("resize", onResize);
      start();
    });
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      clearTimeout(rt);
      io.disconnect();
      host.removeEventListener("pointerdown", onDown);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerup", onUp);
      host.removeEventListener("pointercancel", onUp);
      removeEventListener("resize", onResize);
      host.classList.remove("live");
      gl?.dispose();
    };
  }, []);

  const row = (k: string) => (
    <div className="mq-row" key={k} aria-hidden={k !== "a"}>
      {words.map((w) => <span key={w}>{w}<i>✦</i></span>)}
    </div>
  );
  return (
    <div className="tapes" ref={band} aria-label={words.join(", ")}>
      <div className="tapes-dom">
        <div className="tape t1"><div className="mq">{row("a")}{row("b")}</div></div>
        <div className="tape t2"><div className="mq rev">{row("c")}{row("d")}</div></div>
      </div>
      <canvas className="tape-cv" ref={cv} aria-hidden="true" />
    </div>
  );
}

/* ---------- WebGL ribbon ----------
   Each piece is drawn as one smooth triangle strip: the rope points are interpolated with a Catmull-Rom
   spline (SUB samples per segment), offset ±T/2 along the curve's normal, textured with the tape's row
   (u = distance along the original tape + scroll, repeating). Torn ends are cut in the shader with an
   anti-aliased zigzag. MSAA smooths the edges; the texture is mipmapped at device resolution. */
const SUB = 4;
const VS = `#version 300 es
in vec2 aPos; in vec2 aUv; in vec2 aAB;
uniform vec2 uRes; uniform float uScroll, uRowW;
out vec2 vUv; out vec2 vAB;
void main() {
  vec2 p = aPos / uRes * 2.0 - 1.0;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
  vUv = vec2((aUv.x + uScroll) / uRowW, aUv.y);
  vAB = aAB;
}`;
const FS = `#version 300 es
precision highp float;
in vec2 vUv; in vec2 vAB;
uniform sampler2D uTex; uniform vec2 uTorn; uniform float uSeed, uFade;
out vec4 o;
float h(float x) { return fract(sin(x * 12.9898 + uSeed * 78.233) * 43758.5453); }
float jag(float v, float k) { float t = v * 7.0, i = floor(t); return mix(h(i + k), h(i + 1.0 + k), fract(t)) * 10.0 + 1.0; }
float edge(float d, float j) { return clamp((d - j) / max(fwidth(d), 1e-3) + 0.5, 0.0, 1.0); }
void main() {
  float a = 1.0;
  if (uTorn.x > 0.5) a *= edge(vAB.x, jag(vUv.y, 0.0));
  if (uTorn.y > 0.5) a *= edge(vAB.y, jag(vUv.y, 31.0));
  a *= smoothstep(0.0, uFade, gl_FragCoord.y); // never a hard cut at the canvas's bottom edge
  o = texture(uTex, vUv) * a;
}`;

function createRibbonGL(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const x = gl.createShader(type)!;
    gl.shaderSource(x, src);
    gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x) || "shader");
    return x;
  };
  let prog: WebGLProgram;
  try {
    prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
  } catch (e) {
    console.warn("tapes: WebGL ribbon unavailable, using 2D", e);
    return null;
  }
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const u = { res: U("uRes"), scroll: U("uScroll"), rowW: U("uRowW"), tex: U("uTex"), torn: U("uTorn"), seed: U("uSeed"), fade: U("uFade") };
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  const F = 6 * 4;
  ([["aPos", 0], ["aUv", 8], ["aAB", 16]] as const).forEach(([n, o]) => {
    const l = gl.getAttribLocation(prog, n);
    gl.enableVertexAttribArray(l);
    gl.vertexAttribPointer(l, 2, gl.FLOAT, false, F, o);
  });
  let data = new Float32Array(6 * 2 * (N * SUB + 2));
  const texs = new Map<Tape, WebGLTexture>();

  const setup = (tapes: Tape[]) => {
    texs.forEach((t) => gl.deleteTexture(t));
    texs.clear();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const t of tapes) {
      const tx = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, t.tile!);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      texs.set(t, tx);
      t.tile = null; // uploaded; let the canvas go
    }
  };

  /* fill `data` with the strip for one piece; returns the vertex count */
  const strip = (t: Tape, pc: Piece) => {
    const q = pc.pts, m = q.length, rest = t.rest, half = t.T / 2;
    const P = (i: number) => (i < 0 ? { x: 2 * q[0].x - q[1].x, y: 2 * q[0].y - q[1].y } : i >= m ? { x: 2 * q[m - 1].x - q[m - 2].x, y: 2 * q[m - 1].y - q[m - 2].y } : q[i]);
    const total = (m - 1) * rest, Lt = (N - 1) * rest, shown = t.unroll * Lt;
    if (data.length < 12 * ((m - 1) * SUB + 1)) data = new Float32Array(12 * ((m - 1) * SUB + 1));
    let n = 0, nx = 0, ny = -1;
    for (let i = 0; i < m - 1; i++) {
      const p0 = P(i - 1), p1 = q[i], p2 = q[i + 1], p3 = P(i + 2);
      for (let k = 0; k <= SUB; k++) {
        if (k === SUB && i < m - 2) break; // the next segment starts here
        const f = k / SUB, f2 = f * f, f3 = f2 * f;
        const along = (i + f) * rest, s = pc.i0 * rest + along;
        if (t.unroll < 1 && (t.fromRight ? s < Lt - shown : s > shown)) continue;
        const x = 0.5 * (2 * p1.x + (-p0.x + p2.x) * f + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * f2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * f3);
        const y = 0.5 * (2 * p1.y + (-p0.y + p2.y) * f + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * f2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * f3);
        const dx = 0.5 * (-p0.x + p2.x + 2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * f + 3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * f2);
        const dy = 0.5 * (-p0.y + p2.y + 2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * f + 3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * f2);
        const d = Math.hypot(dx, dy);
        if (d > 1e-4) {
          nx = -dy / d;
          ny = dx / d;
        }
        const a = along, b = total - along;
        data.set([x - nx * half, y - ny * half, s, 0, a, b, x + nx * half, y + ny * half, s, 1, a, b], n * 6);
        n += 2;
      }
    }
    return n;
  };

  return {
    maxTex: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE) as number, 8192),
    setup,
    draw(tapes: Tape[], W: number, H: number) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform2f(u.res, W, H);
      gl.uniform1i(u.tex, 0);
      gl.uniform1f(u.fade, 160 * (canvas.height / H));
      gl.activeTexture(gl.TEXTURE0);
      for (const t of [...tapes].reverse()) {
        const tx = texs.get(t);
        if (!tx) continue;
        gl.bindTexture(gl.TEXTURE_2D, tx);
        gl.uniform1f(u.scroll, ((t.scroll % t.rowW) + t.rowW) % t.rowW);
        gl.uniform1f(u.rowW, t.rowW);
        for (const pc of t.pieces) {
          const n = strip(t, pc);
          if (n < 4) continue;
          gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, n * 6), gl.STREAM_DRAW);
          gl.uniform2f(u.torn, pc.tornA ? 1 : 0, pc.tornB ? 1 : 0);
          gl.uniform1f(u.seed, pc.i0 + 1);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, n);
        }
      }
    },
    dispose() {
      texs.forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}
