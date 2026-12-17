"use client";
import { CSSProperties, ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { FitBox } from "./FitBox";
import { buildMaze } from "./Phone";
import { makeRnd, sfx } from "@/lib/sfx";
import type { Fx, Sec } from "@/lib/music";
import { music } from "@/lib/music";
import { bakeChalk, bigOpts, getChalk, type BakedLine, type Phrase } from "@/lib/chalk";

export type Bg = "void" | "paper" | "orange" | "pinkbg";
export interface Frame {
  bg: Bg;
  s: number; // length in 16th notes
  m: Sec; // song section
  fx?: Fx[]; // one-shot sounds on the cut
  node?: ReactNode;
  poster?: boolean;
  tint?: number;
  glitch?: boolean; // scanline tear on the cut
  big?: { words: number; every?: number }; // a Big phrase's timing, for its sounds when the picture is a video
}

/* ---------- timing ----------
   Everything inside a frame is placed on the song's grid (music.snap). In ref mode the frames are
   stretched to the reference edit's cuts, so a "step" of the frame (music.stepDur) is elastic, but
   the song under it keeps a steady 126 bpm. Proportional things (typing, word reveals) count frame
   steps and snap each one to the nearest 16th; physical landings (slam, tap, swipe, fling) happen a
   number of real beats after the cut, on an 8th. The matching sounds in music.ts playFx use the
   same formulas, so picture and sound land together. */
const sec = (x: number) => Math.max(0, x - music.now()); // visual-clock time → seconds from now
const css = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.toFixed(3) + "s"])) as CSSProperties;
const G = ({ children, className = "", style }: { children: ReactNode; className?: string; style?: CSSProperties }) => (
  <p className={"sm glow " + className} style={style}>{children}</p>
);

/* how many of these moments (visual clock) have passed, read off the music clock every frame */
function useClock(times: number[]) {
  const [n, setN] = useState(0);
  useEffect(() => {
    let raf = 0, k = 0;
    const loop = () => {
      const now = music.now() + 0.004;
      let m = k;
      while (m < times.length && times[m] <= now) m++;
      if (m !== k) setN((k = m));
      if (k < times.length) raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [times]);
  return n;
}

/* ticks inside a frame: 0 on the cut, then +1 every `every` frame steps (after `delay`), capped at max.
   Each tick is snapped to the song's grid (div 4 = 16ths); div 0 = unsnapped (for the stop-motion boil) */
function useTick(max: number, every = 1, delay = 0, div = 4) {
  const [times] = useState(() => {
    const t0 = music.frameStart(), sd = music.stepDur; // stepDur is warped in ref mode
    return Array.from({ length: max }, (_, k) => {
      const x = t0 + (delay + (k + 1) * every) * sd;
      return div ? music.snap(x, div) : x;
    });
  });
  return useClock(times);
}
/* `beats` real beats after the cut, on the nearest 8th, as seconds from now (for CSS delays/durations) */
const beatsIn = (beats: number) => sec(music.snap(music.frameStart() + beats * music.gridBeat, 2));

/* small copy builds word by word, like someone typing it to you */
function Words({ text, every = 2, className = "" }: { text: string; every?: number; className?: string }) {
  const w = text.split(" ");
  const n = useTick(w.length - 1, every);
  return (
    <p className={"sm glow words " + className}>
      {w.map((x, i) => <span key={i} className={i <= n ? "on" : ""}>{x}{i < w.length - 1 ? " " : ""}</span>)}
    </p>
  );
}

/* ---------- set pieces ---------- */

function Ripple() {
  return (
    <div className="ripple">
      {[0, 1, 2, 3].map((i) => <i key={i} style={{ animationDelay: `${i * 90}ms` }} />)}
      <b />
    </div>
  );
}

/* counts up for two beats, then slams on the beat with the impact (fx "count" lands at the same time) */
function Counter() {
  const el = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t0 = music.frameStart();
    const D = music.snap(t0 + 2 * music.gridBeat, 2) - t0, N = 2617;
    let raf = 0;
    const f = () => {
      const p = Math.min(1, Math.max(0, (music.now() - t0) / D)), v = Math.round(N * (1 - (1 - p) ** 3));
      if (el.current) el.current.textContent = v.toLocaleString("en-US");
      if (p < 1) raf = requestAnimationFrame(f);
      else box.current?.classList.add("landed");
    };
    f();
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="counter" ref={box}>
      <span ref={el} className="cnum">0</span>
      <p className="sm">times a day</p>
    </div>
  );
}

/* THE SAME types itself out letter by letter, every letter adding a row, until the
   screen is a wall of it; the wall flips pink, then everything but one line cuts away */
const SAME = ["T", "TH", "THE", "THE S", "THE SA", "THE SAM", "THE SAME"];
function Same() {
  const n = useTick(12);
  const word = SAME[Math.min(n, SAME.length - 1)];
  const rows = Math.min(n + 1, 7);
  const stage = n >= 12 ? " thin" : n >= 7 ? " flip" : "";
  return (
    <div className={"same" + stage}>
      <FitBox cls="same-wall" lines={Array(rows).fill(word)} opts={{ wide: true, rows, scale: 1, gap: 0.03 }} />
      <div className="same-one"><FitBox lines={["the same"]} opts={{ fill: true, max: 1.7 }} /></div>
    </div>
  );
}

/* a black slab slams down one beat after the cut and squashes the word flat (fx "thud" squelches there) */
function Flat() {
  const [st] = useState(() => css({ "--hit": Math.max(0.12, beatsIn(1)) }));
  return (
    <div className="flat" style={st}>
      <div className="flat-word"><FitBox lines={["flat"]} opts={{ fill: true, max: 1.8 }} /></div>
      <div className="slab" />
    </div>
  );
}

/* "alive" can't sit still: it shuffles through typefaces before it settles */
const MORPH = ["var(--f-inter)", "Georgia, serif", "ui-monospace, Menlo, monospace", "var(--f-anton)", "var(--f-goth)"];
function Alive() {
  // a new face every frame step (on the 16ths); once it settles, the heartbeat (two beats long) starts on
  // the song's next beat
  const [tm] = useState(() => {
    const t0 = music.frameStart(), sd = music.stepDur, b = music.gridBeat;
    const times = MORPH.slice(1).map((_, k) => music.snap(t0 + (k + 1) * sd));
    const settle = times[times.length - 1];
    let beat = music.snap(settle, 1);
    if (beat < settle - 0.004) beat += b;
    return { times, hb: css({ animationDelay: beat - settle, animationDuration: 2 * b }) };
  });
  const n = useClock(tm.times);
  const settled = n >= MORPH.length - 1;
  return (
    <div style={{ textAlign: "center" }}>
      <G>it should feel</G>
      <p className={"goth alive" + (settled ? " settled" : "")} style={{ fontFamily: MORPH[n], ...(settled ? tm.hb : null) }}>Alive</p>
    </div>
  );
}

/* a real button press: on every beat a finger lands, the word sinks, then springs back */
/* a new fingertip on every beat, each landing somewhere else; the word sinks toward it */
const TAPS = [[58, 52], [30, 36], [74, 70], [40, 66]];
function Tap() {
  // a fingertip on the cut and then on every beat of the song (fx "tap" clicks on the same 8ths)
  const [times] = useState(() => [1, 2, 3].map((k) => music.snap(music.frameStart() + k * music.gridBeat, 2)));
  const n = useClock(times);
  const [x, y] = TAPS[Math.min(n, TAPS.length - 1)];
  const press = useRef<HTMLDivElement>(null);
  useEffect(() => {
    press.current?.animate(
      [
        { transform: "scale(1)", filter: "brightness(1)", easing: "cubic-bezier(0.3, 0, 0.6, 1)" },
        { transform: "scale(0.93)", filter: "brightness(0.82)", easing: "cubic-bezier(0.2, 1.6, 0.4, 1)", offset: 0.07 },
        { transform: "scale(1)", filter: "brightness(1)", offset: 0.45 },
        { transform: "scale(1)", filter: "brightness(1)" },
      ],
      { duration: music.gridBeat * 1000 }
    );
  }, [n]);
  return (
    <div className="tapf" style={{ "--beat": music.gridBeat + "s", "--tx": x + "%", "--ty": y + "%" } as CSSProperties}>
      <div className="tap-press" ref={press}>
        <FitBox lines={["tap"]} opts={{ fill: true, max: 1.6 }} />
      </div>
      <i key={n} className="touch" />
    </div>
  );
}

/* momentum scroll: a list flings past, decelerates, overscrolls and rubber-bands */
/* the overshoot lands 1.5 beats after the cut, on an 8th (fx "boing" twangs there) */
function Rubber() {
  const [st] = useState(() => css({ "--fl": Math.max(0.3, beatsIn(1.5)) / 0.62 }));
  return (
    <div className="mscroll" style={st}>
      <div className="mlist">
        <FitBox cls="mlist-in" lines={Array(13).fill("scroll")} keep={11} opts={{ wide: true, rows: 13, scale: 1, gap: 0.08 }} />
      </div>
      <i className="mbar" />
    </div>
  );
}

/* the word lands on the next 8th after the cut (fx "swipe" thumps there) */
function Swipe() {
  const [st] = useState(() => css({ "--sw": Math.max(0.15, beatsIn(0.5)) / 0.55 }));
  return (
    <div className="swipe" style={st}>
      <div className="streaks">{[0, 1, 2, 3, 4, 5].map((i) => <i key={i} style={{ top: `${14 + i * 14}%`, animationDelay: `${i * 25}ms` }} />)}</div>
      <div className="swipe-in"><FitBox lines={["swipe"]} opts={{ fill: true, max: 1.6 }} /></div>
    </div>
  );
}

/* two fingertips land on the cut, pinch in on the next beat (the word shrinks), spread on the one after
   (it bursts back past full size); fx "pinch" squeaks on the same 8ths */
const PINCH = [{ s: 1, d: 30 }, { s: 0.42, d: 8 }, { s: 1.1, d: 40 }];
function Pinch() {
  const [times] = useState(() => [1, 2].map((k) => music.snap(music.frameStart() + k * music.gridBeat, 2)));
  const p = PINCH[useClock(times)];
  return (
    <div className="pinch" style={{ "--ps": p.s, "--pd": p.d + "vmin" } as CSSProperties}>
      <div className="pinch-w"><FitBox lines={["pinch"]} opts={{ fill: true, max: 1.6 }} /></div>
      <i className="pf a" />
      <i className="pf b" />
    </div>
  );
}

/* the word physically buzzes on every haptic transient */
function Haptics() {
  // buzz on every beat of the song: one beat per cycle, phased so the kick of the cycle is on the beat
  const [st] = useState(() => {
    const b = music.gridBeat, now = music.now();
    let last = music.snap(now, 1);
    if (last > now) last -= b;
    return css({ "--beat": b, "--ph": -(now - last) });
  });
  return (
    <div className="haptics">
      <G>should answer</G>
      <div className="buzz" style={st}>
        <FitBox cls="box rel" lines={["back."]} opts={{ fill: true, max: 1.5, hv: 0.5 }} />
      </div>
    </div>
  );
}

const Metal = () => (
  <div className="metal">
    <FitBox lines={["metal"]} opts={{ fill: true, max: 1.7 }} />
  </div>
);

const FONT: Record<string, string[]> = {
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
};
function Pixel() {
  const cells = useMemo(() => {
    const r = makeRnd(31);
    const q = (music.gridBeat * 1000) / 8; // squares pop on the song's 32nds through the first beat, like the blips
    const out: { x: number; y: number; d: number; c: string }[] = [];
    "PIXEL".split("").forEach((ch, k) =>
      FONT[ch].forEach((row, y) => row.split("").forEach((b, x) => b === "1" && out.push({ x: k * 6 + x, y, d: Math.floor(r() * 8) * q, c: r() < 0.8 ? "#ff86cf" : "#fff" })))
    );
    return out;
  }, []);
  return (
    <div className="pixel">
      <svg viewBox="-1 -1 31 9">
        {cells.map((c, i) => <rect key={i} x={c.x} y={c.y} width=".9" height=".9" fill={c.c} style={{ animationDelay: c.d + "ms" }} />)}
      </svg>
    </div>
  );
}

/* the maze + its A* are worked out while the gate is up, not on the cut */
let mazeMemo: { wide: boolean; m: ReturnType<typeof buildMaze> } | null = null;
function getMaze() {
  const wide = innerWidth > innerHeight;
  if (mazeMemo?.wide !== wide) mazeMemo = { wide, m: wide ? buildMaze(27, 13, 7) : buildMaze(11, 19, 7) };
  return mazeMemo.m;
}
function MazeFrame() {
  const m = useMemo(() => getMaze(), []);
  // cells light up over the first 8 frame steps, the path lands on an 8th and draws over 4 steps (fx "maze")
  const [tm] = useState(() => {
    const t0 = music.frameStart(), sd = music.stepDur;
    const done = sec(music.snap(t0 + 8 * sd, 2));
    return { per: (done * 1000) / Math.max(1, m.visited.length), done, draw: Math.max(music.gridBeat / 2, 4 * sd) };
  });
  const per = tm.per;
  return (
    <div className="bigmaze">
      <G className="mz-cap">(not) lost</G>
      <svg viewBox={`-0.3 -0.3 ${m.cols + 0.6} ${m.rows + 0.6}`}>
        {m.visited.map((c, i) => (
          <rect key={c} x={(c % m.cols) + 0.1} y={((c / m.cols) | 0) + 0.1} width=".8" height=".8" rx=".2" className="bm-v" style={{ animationDelay: `${i * per}ms` }} />
        ))}
        <path d={m.walls} className="bm-w" />
        <rect x="0" y="0" width={m.cols} height={m.rows} className="bm-f" />
        <path d={m.path} className="bm-p" pathLength="1" style={{ animationDelay: `${tm.done}s`, animationDuration: `${tm.draw}s` }} />
        <circle cx=".5" cy=".5" r=".3" className="bm-s" />
        <circle cx={m.cols - 0.5} cy={m.rows - 0.5} r=".3" className="bm-e" />
      </svg>
      <p className="mono">a* · {m.visited.length} cells visited · every step makes a sound</p>
    </div>
  );
}

const Winner = () => (
  <div className="winner">
    <div className="rays" />
    <G className="w-top">apple swift student challenge</G>
    <div className="w-box"><FitBox lines={["winner"]} opts={{ fill: true, max: 1.5, hv: 0.44 }} cls="box rel" /></div>
    <G className="w-bot">2025</G>
  </div>
);

/* a big word types itself out; every new letter refits it to the screen, then the colours flip */
function TypeOn({ word, flipAt }: { word: string; flipAt?: number }) {
  const n = useTick(word.length + 2);
  const shown = word.slice(0, Math.min(n + 1, word.length));
  return (
    <div className={"typeon" + (flipAt != null && n >= flipAt ? " flip" : "")}>
      <FitBox lines={[shown]} opts={{ fill: true, max: 1.6 }} />
    </div>
  );
}

/* two words start at the edges, drift in, collide, and burst into one */
function Collide({ a, b, big }: { a: string; b: string; big: string }) {
  const n = useTick(8);
  const hit = n >= 8;
  return (
    <div className={"collide" + (hit ? " hit" : "")}>
      {!hit && (
        <div className="cl-pair" style={{ "--p": n / 8 } as CSSProperties}>
          <p className="sm glow cl-a">{a}</p>
          <p className="sm glow cl-b">{b}</p>
        </div>
      )}
      {hit && (
        <>
          <div className="burst">{Array.from({ length: 14 }, (_, i) => <i key={i} style={{ "--a": `${i * 25.7}deg`, "--d": `${(i % 4) * 30}ms` } as CSSProperties}>✦</i>)}</div>
          <FitBox cls="box cl-big" lines={[big]} opts={{ fill: true, max: 1.5, hv: 0.42 }} />
        </>
      )}
    </div>
  );
}

/* ---------- plates: public-domain engravings, duotoned to the palette ---------- */
const VIS = ["hands", "eye", "meteors", "horse", "moon", "comet", "maze", "rose", "eclipse", "fire", "figures", "smear"] as const;
type Vis = (typeof VIS)[number];
const url = (v: Vis) => `/visuals/${v}.jpg`;
const ghostUrl = (v: Vis) => `/visuals/${v}-g.webp`;

/* hand-drawn stop-motion plates: stills in /visuals/<v>/<k>.webp stepped on the music clock,
   one frame per half step (~60ms). `order` plays once, then `loop` repeats (the redraw "boil"). */
const SEQ: Partial<Record<Vis, { n: number; order: number[]; loop: number[] }>> = {
  // straight, glance left, glance right, blink, back: fits the ~0.5s the eye is on screen
  eye: { n: 5, order: [1, 5, 2, 2, 3, 3, 4, 4, 1], loop: [5, 1] },
  // fingertips drift closer (2) and apart (3) through the ~1s hit, boiling between redraws (4, 5)
  hands: { n: 5, order: [1, 4, 1, 5, 2, 4, 2, 5, 1, 4, 3, 5, 3, 4, 1, 5], loop: [4, 1, 5, 1] },
  // the shower falls down-left (1 → 2 → 3), then a fresh wave starts; 4 is a redraw of 1
  meteors: { n: 4, order: [1, 4, 2, 2, 3, 3, 1, 4], loop: [2, 2, 3, 3, 1, 4] },
  // one gallop stride per ~0.24s: gathered (1/4) → push-off (3) → full stretch (2, held)
  horse: { n: 4, order: [1, 3, 2, 2, 4, 3, 2, 2], loop: [1, 3, 2, 2, 4, 3, 2, 2] },
  rose: { n: 4, order: [1, 4, 1, 4, 3, 3, 2, 2], loop: [3, 2, 3, 2] },
  eclipse: { n: 4, order: [4, 3, 2, 2, 1, 1, 1, 1], loop: [3, 4, 2, 2, 1, 1, 1, 1] },
  moon: { n: 4, order: [1, 1, 2, 2, 3, 4, 3, 4], loop: [3, 4] },
  comet: { n: 4, order: [1, 1, 2, 2, 3, 3, 4, 4], loop: [4, 3, 4, 2] },
  // two hand-drawn takes, flicked so the flames / stars / strokes boil
  fire: { n: 2, order: [1, 2], loop: [1, 1, 2, 2] },
  figures: { n: 2, order: [1, 2], loop: [1, 1, 2, 2] },
  smear: { n: 2, order: [1, 2], loop: [1, 2] },
};
/* plate assets have the static film grade (contrast/saturate/sepia, halation bloom) baked in by
   scripts/bake-plates.ts; g<k> is the red ghost, f1 the engraving-graded still for the Flick montage */
const seqUrl = (v: Vis, k: number) => `/visuals/${v}/${k}.webp`;
const seqGhost = (v: Vis, k: number) => `/visuals/${v}/g${k}.webp`;
/* a single still for montages: the first drawn take if the plate is a sequence */
const still = (v: Vis) => (SEQ[v] ? `/visuals/${v}/f1.webp` : url(v));
const stillGhost = (v: Vis) => (SEQ[v] ? seqGhost(v, 1) : ghostUrl(v));

/* every phrase drawn in pastel over a plate, in the order they appear (see buildFrames) */
const CHALK: Phrase[] = [
  { text: "every", ink: true },
  { text: "every", ink: false },
  { text: "down to the", ink: false },
  { text: "and back up to every", ink: false },
  { text: "apple liked it", ink: true },
];

/* decoded plate frames, held for the whole visit so Safari doesn't drop them and re-decode on the cut */
const decoded: HTMLImageElement[] = [];
function allPlateUrls() {
  const u: string[] = [];
  VIS.forEach((v) => {
    if (SEQ[v]) {
      for (let k = 1; k <= SEQ[v]!.n; k++) u.push(seqUrl(v, k), seqGhost(v, k));
      u.push(still(v));
    } else u.push(url(v), ghostUrl(v));
  });
  return u;
}
async function predecode(urls: string[]) {
  if (decoded.length) return;
  let i = 0;
  const worker = async () => {
    while (i < urls.length) {
      const img = new Image();
      img.fetchPriority = "low";
      img.src = urls[i++];
      decoded.push(img);
      await img.decode().catch(() => {});
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

/* mounted with the gate when the intro plays live: fetch + decode the plates, bake the chalk type, solve the
   maze. Not a <link rel=preload> in the HTML: the server can't tell Safari apart, which plays a video instead
   (lib/introVideo.ts) and would download every plate for nothing */
export function Preload() {
  useEffect(() => {
    getMaze();
    predecode(allPlateUrls())
      .then(() => bakeChalk(CHALK))
      .then(() => (document.documentElement.dataset.introReady = "1")); // scripts/render-video.ts waits for this
  }, []);
  return null;
}

/* the picture is a video (Safari): only the sound each word of a Big phrase makes as it lands */
export function Blups({ words, every = 1 }: { words: number; every?: number }) {
  const n = useTick(words - 1, every);
  useEffect(() => sfx.blup(n), [n]);
  return null;
}

/* stacked, pre-decoded frames; a frame swap is a visibility flip, not a new background-image */
/* plain <img> on purpose: next/image would re-encode the baked grade and lazy-load, defeating the predecode */
/* eslint-disable @next/next/no-img-element */
function PlateImg({ srcs, ghosts, k = 0, pos, className = "", style }: { srcs: string[]; ghosts: string[]; k?: number; pos?: string; className?: string; style?: CSSProperties }) {
  const op = pos ? { objectPosition: pos } : undefined;
  return (
    <div className={"plate-img " + className} style={style}>
      {srcs.map((s, i) => <img key={s} src={s} alt="" decoding="sync" draggable={false} className={i === k ? "on" : undefined} style={op} />)}
      <div className="plate-ghost">
        {ghosts.map((s, i) => <img key={s} src={s} alt="" decoding="sync" draggable={false} className={i === k ? "on" : undefined} style={op} />)}
      </div>
    </div>
  );
}

/* eslint-enable @next/next/no-img-element */

function SeqImg({ v, pos }: { v: Vis; pos: string }) {
  const { n: count, order, loop } = SEQ[v]!;
  const n = useTick(order.length + 64, 0.5, 0, 0); // the boil isn't musical: half steps, unsnapped
  const k = n < order.length ? order[n] : loop[(n - order.length) % loop.length];
  const ks = Array.from({ length: count }, (_, i) => i + 1);
  return <PlateImg className="drawn" srcs={ks.map((i) => seqUrl(v, i))} ghosts={ks.map((i) => seqGhost(v, i))} k={k - 1} pos={pos} />;
}

/* a full-bleed image that punches in and slowly pushes toward camera; optional text on top */
function Plate({ v, pos = "50% 50%", children }: { v: Vis; pos?: string; children?: ReactNode }) {
  return (
    <div className="plate">
      {SEQ[v] ? <SeqImg v={v} pos={pos} /> : <PlateImg srcs={[url(v)]} ghosts={[ghostUrl(v)]} pos={pos} />}
      {children && <div className="plate-txt">{children}</div>}
    </div>
  );
}

/* big poster type over a plate: one word per line, all lines justified to the same width,
   building word by word and refitting as each one lands (like the video's type-on) */
function Big({ text, ink, every = 1 }: { text: string; ink?: boolean; every?: number }) {
  const w = text.split(" ");
  const n = useTick(w.length - 1, every);
  useEffect(() => sfx.blup(n), [n]); // each word "drawn" on lands with a blup
  // the pastel look pre-rendered during the gate (lib/chalk.ts); picked once so it can't swap mid-frame.
  // Not baked yet (or resized since) → the live SVG filter, same look, just slower
  const [bake] = useState(() => getChalk(text, !!ink));
  // laid out once for the whole phrase, lines revealed in place: nothing shifts as words land
  return (
    <div className="bigw" data-n={n}>
      <FitBox
        cls={"bigfill ptype" + (ink ? " ink" : "") + (bake ? " baked" : "")}
        lines={w}
        opts={bigOpts(w.length)}
        extra={bake ? (k) => <Baked line={bake.lines[k]} /> : undefined}
      />
    </div>
  );
}

/* one line's 3 boil variants; intro.css flips them on the same 16th-note cycle the live filter used */
function Baked({ line }: { line: BakedLine }) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    el.current?.replaceChildren(...line.v);
  }, [line]);
  return <div ref={el} className="bk" aria-hidden="true" style={{ left: line.x, top: line.y, width: line.w, height: line.h }} />;
}

/* rapid collage: a new plate every step, each one jolted off-centre */
function Flick({ vs }: { vs: Vis[] }) {
  const n = useTick(vs.length - 1);
  const v = vs[Math.min(n, vs.length - 1)];
  return (
    <div className="plate flick">
      <PlateImg key={n} srcs={[still(v)]} ghosts={[stillGhost(v)]} pos="0% 0%" style={{ "--j": n % 2 ? 1 : -1 } as CSSProperties} />
      <span key={"c" + n} className="flick-n">{String(n + 1).padStart(2, "0")}</span>
    </div>
  );
}

/* ---------- the sequence ---------- */

export const buildFrames = (): Frame[] => {
  const poster: [string[], number][] = [
    [["tactile."], 4], [["native."], 4], [["fast."], 4], [["human."], 4],
    [["feel"], 4], [["feel", "every"], 4], [["feel", "every", "pixel."], 8],
  ];
  return [
    {
      bg: "void", s: 0, m: "a",
      node: (
        <>
          <div className="gate">
            <div className="gate-in">
              <span className="eye" aria-hidden="true" />
              <span className="gate-title">Ready?</span>
              <span className="pill">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <path fill="currentColor" d="M2.5 2.9c0-1.6 1.4-2.3 2.8-1.5l8.4 5.1c1.2.7 1.2 2.3 0 3l-8.4 5.1c-1.4.8-2.8.1-2.8-1.5Z" />
                </svg>
                play intro
              </span>
            </div>
          </div>
          <div className="tap">
            <div className="warn" role="note" aria-label="Photosensitivity warning" data-sq>
              <svg className="warn-ic" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2.8 22.4 20.6H1.6Z" fill="currentColor" />
                <path d="M12 9.6v4.8" stroke="#ffe14a" strokeWidth="2.4" strokeLinecap="round" />
                <circle cx="12" cy="17.4" r="1.3" fill="#ffe14a" />
              </svg>
              <div>
                <b>Photosensitivity warning</b>
                <p>This intro has rapid flashing lights and strobing colours. If you&apos;re sensitive to flashing, skip it.</p>
              </div>
              <button type="button" className="warn-skip" data-skip data-sq>skip to site</button>
            </div>
          </div>
        </>
      ),
    },
    // A · touch
    { bg: "void", s: 8, m: "a", fx: ["projector", "boom"], node: <Ripple /> },
    { bg: "paper", s: 12, m: "a", node: <Words text="you touch glass" className="ink" /> },
    { bg: "void", s: 8, m: "a", fx: ["impact"], node: <Plate v="hands" /> },
    { bg: "paper", s: 16, m: "a", fx: ["count"], node: <Counter /> },
    { bg: "void", s: 12, m: "a", node: <Words text="most of it feels" /> },
    { bg: "orange", s: 16, m: "a", fx: ["thin"], node: <Same /> },
    { bg: "orange", s: 12, m: "a", fx: ["thud"], node: <Flat /> },
    { bg: "void", s: 8, m: "a", fx: ["swell"], node: <Alive /> },
    { bg: "void", s: 4, m: "a", fx: ["impact"], node: <Plate v="figures" /> },
    // B · gestures (drums in)
    { bg: "void", s: 4, m: "b", fx: ["impact", "woah"], big: { words: 1 }, node: <Plate v="eye"><Big text="every" ink /></Plate> },
    { bg: "orange", s: 12, m: "b", fx: ["tap"], node: <Tap /> },
    { bg: "void", s: 4, m: "b", fx: ["kaboom"], big: { words: 1 }, node: <Plate v="smear"><Big text="every" /></Plate> },
    { bg: "void", s: 12, m: "b", fx: ["boing"], node: <Rubber /> },
    { bg: "void", s: 4, m: "b", big: { words: 1 }, node: <Plate v="horse"><Big text="every" ink /></Plate> },
    { bg: "paper", s: 12, m: "b", fx: ["swipe"], node: <Swipe /> },
    { bg: "void", s: 4, m: "b", big: { words: 1 }, node: <Plate v="rose"><Big text="every" /></Plate> },
    { bg: "orange", s: 12, m: "b", fx: ["pinch"], node: <Pinch /> },
    { bg: "void", s: 16, m: "b", fx: ["buzz"], node: <Haptics /> },
    // break · deeper
    { bg: "void", s: 12, m: "brk", fx: ["impact", "glitch"], glitch: true, node: <Words text="so i go deeper" /> },
    { bg: "void", s: 12, m: "brk", big: { words: 3, every: 2 }, node: <Plate v="moon"><Big text="down to the" every={2} /></Plate> },
    { bg: "void", s: 16, m: "brk", fx: ["shing"], node: <Metal /> },
    { bg: "void", s: 12, m: "brk", big: { words: 5, every: 1 }, node: <Plate v="comet" pos="20% 45%"><Big text="and back up to every" every={1} /></Plate> },
    { bg: "void", s: 12, m: "brk", fx: ["blips"], node: <Pixel /> },
    // up · the win
    { bg: "orange", s: 12, m: "up", fx: ["impact", "type"], node: <TypeOn word="2025." flipAt={6} /> },
    { bg: "void", s: 8, m: "up", fx: ["impact"], node: <Plate v="maze" /> },
    { bg: "void", s: 16, m: "up", fx: ["maze"], node: <MazeFrame /> },
    { bg: "void", s: 12, m: "up", big: { words: 3, every: 2 }, node: <Plate v="fire"><Big text="apple liked it" ink every={2} /></Plate> },
    { bg: "void", s: 8, m: "up", fx: ["impact"], node: <Plate v="eclipse" /> },
    { bg: "void", s: 16, m: "up", fx: ["braam"], node: <Winner /> },
    { bg: "void", s: 16, m: "up", fx: ["swell", "burst"], glitch: true, node: <Collide a="made" b="by hand" big="by hand." /> },
    { bg: "void", s: 8, m: "up", fx: ["blips"], glitch: true, node: <Flick vs={["hands", "fire", "eye", "figures", "eclipse", "smear", "meteors", "comet"]} /> },
    // drop · poster
    ...poster.map(([a, s], i): Frame => ({
      bg: "pinkbg", s, m: "drop", poster: true, tint: [1, 2, 3, 0, 2, 2, 0][i], fx: i === 0 ? ["impact", "woah"] : i === 4 ? ["impact"] : undefined,
      node: (
        <>
          <FitBox cls={"pbox" + (i < 4 ? " solo" : "")} lines={a} opts={{ justify: true, max: i < 4 ? 2.6 : 1.5, gap: 0.06 }} />
        </>
      ),
    })),
  ];
};
