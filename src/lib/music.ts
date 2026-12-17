/* An original, fully procedural score for the intro: 126 bpm, F minor.
   FM bells, sidechained pads, trap drums, an 808, cinematic braams, a synthesized
   "WOAH" choir stab, reverse swells and gesture foley (tap, rubber-band, swipe, haptics).
   The intro is cued off this clock, so every cut, flash and colour flip lands on the beat.
   The final map entry marks the handoff to the site. */
import { audio } from "./sfx";

export type Sec = "a" | "b" | "brk" | "up" | "drop" | "end";
export type Fx = "boom" | "impact" | "woah" | "braam" | "thud" | "swell" | "count" | "tap" | "boing" | "swipe" | "buzz" | "glitch" | "blips" | "shing" | "thin" | "projector" | "kaboom" | "type" | "maze" | "burst" | "pinch";
/* foley: sounds that belong to what's on screen. In ref mode the track carries the music (so the score's
   own hits stay silent) but these still play, a touch under the track, timed to the same grid */
const FOLEY = new Set<Fx>(["thud", "count", "tap", "boing", "swipe", "buzz", "glitch", "blips", "shing", "thin", "projector", "type", "maze", "burst", "pinch"]);
export interface Cue {
  start: number;
  len: number;
  sec: Sec;
  fx?: Fx[];
}

export const BPM = 126;
export const STEP = 60 / BPM / 4; // one 16th note, ~119ms

const NOTE = (n: string) => {
  const m = n.match(/^([A-G])(b|#)?(-?\d)$/)!;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1] as "C"] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
  return 440 * 2 ** ((base + 12 * (+m[3] + 1) - 69) / 12);
};

const CHORDS = [
  ["Db3", "F3", "Ab3", "C4"],
  ["Bb2", "Db3", "F3", "Ab3"],
  ["F3", "Ab3", "C4", "Eb4"],
  ["Eb3", "G3", "Bb3", "Db4"],
];
const ROOTS = ["Db2", "Bb1", "F2", "Eb2"];
const PENTA = ["F4", "Ab4", "Bb4", "C5", "Eb5", "F5", "Ab5", "Bb5", "C6", "Eb6", "F6"];
const MEL_A: Record<number, string> = { 0: "F5", 4: "Ab5", 6: "C6", 12: "Bb5", 16: "F5", 20: "Ab5", 22: "C6", 24: "F6", 26: "Eb6", 28: "C6" };
const MEL_B: Record<number, string> = {
  0: "C6", 2: "Ab5", 4: "F5", 6: "Ab5", 8: "C6", 10: "Eb6", 12: "F6", 14: "Eb6",
  16: "C6", 18: "Ab5", 20: "Bb5", 22: "C6", 24: "Ab5", 26: "F5", 28: "Eb5", 30: "F5",
};

/* ---------- plumbing ---------- */

const c = () => audio.ctx!;
/* while the post-intro groove plays, voices route through their own fader so it can fade out */
type Sink = { dry: GainNode; wet: GainNode };
let sink: Sink | null = null;
const out = (node: AudioNode, wet = 0) => {
  node.connect(sink?.dry ?? audio.bus!);
  if (wet) {
    const s = c().createGain();
    s.gain.value = wet;
    node.connect(s).connect(sink?.wet ?? audio.verb!);
  }
};

let duckBus: GainNode | null = null; // pads + bells go through here and pump with the kick
let duckSink: Sink | null = null;
const duck = () => {
  if (!duckBus || duckBus.context !== c() || duckSink !== sink) {
    duckBus = c().createGain();
    duckSink = sink;
    out(duckBus, 0.6);
  }
  return duckBus;
};
const pump = (t: number, depth = 0.75) => {
  const g = duck().gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(1 - depth, t);
  g.linearRampToValueAtTime(1, t + 0.22);
};

let shaper: WaveShaperNode | null = null;
let shaperSink: Sink | null = null;
const drive = () => {
  if (shaper && shaper.context === c() && shaperSink === sink) return shaper; // one per sink, like duck()
  shaperSink = sink;
  shaper = c().createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < 1024; i++) curve[i] = Math.tanh(((i / 1023) * 2 - 1) * 3.4);
  shaper.curve = curve;
  const lp = c().createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1300;
  shaper.connect(lp);
  out(lp);
  return shaper;
};

const env = (g: AudioParam, t: number, a: number, peak: number, d: number) => {
  g.setValueAtTime(0.0001, t);
  g.exponentialRampToValueAtTime(peak, t + a);
  g.exponentialRampToValueAtTime(0.0001, t + a + d);
};

function noise(t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, peak: number, a = 0.002, wet = 0, q = 0.8) {
  const s = c().createBufferSource(), f = c().createBiquadFilter(), g = c().createGain();
  s.buffer = audio.noise()!;
  s.loop = true;
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g.gain, t, a, peak, dur);
  s.connect(f).connect(g);
  out(g, wet);
  s.start(t, Math.random());
  s.stop(t + a + dur + 0.05);
  return g;
}

/* ---------- instruments ---------- */

function bell(n: string, t: number, v = 0.14, dur = 1.5) {
  const f = NOTE(n);
  const car = c().createOscillator(), mod = c().createOscillator(), mg = c().createGain(), g = c().createGain();
  car.frequency.value = f;
  mod.frequency.value = f * 3.5;
  mg.gain.setValueAtTime(f * 1.4, t);
  mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.35);
  mod.connect(mg).connect(car.frequency);
  const p = c().createOscillator(), pg = c().createGain();
  p.type = "triangle";
  p.frequency.value = f * 2;
  pg.gain.value = 0.25;
  p.connect(pg).connect(g);
  car.connect(g);
  env(g.gain, t, 0.004, v, dur);
  g.connect(duck());
  [car, mod, p].forEach((o) => (o.start(t), o.stop(t + dur + 0.05)));
}

function pad(notes: string[], t: number, dur: number, cut = 900, v = 0.045) {
  const lp = c().createBiquadFilter(), g = c().createGain();
  lp.type = "lowpass";
  lp.frequency.value = cut;
  lp.Q.value = 0.6;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.25);
  g.gain.setValueAtTime(v, t + Math.max(0.26, dur - 0.1));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5);
  lp.connect(g).connect(duck());
  for (const n of notes)
    for (const det of [-9, 0, 8]) {
      const o = c().createOscillator();
      o.type = "sawtooth";
      o.frequency.value = NOTE(n);
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.6);
    }
}

function stab(notes: string[], t: number, v = 0.05) {
  const lp = c().createBiquadFilter(), g = c().createGain();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(5200, t);
  lp.frequency.exponentialRampToValueAtTime(900, t + 0.2);
  env(g.gain, t, 0.003, v, 0.24);
  lp.connect(g);
  out(g, 0.4);
  for (const n of notes)
    for (const det of [-14, 0, 13]) {
      const o = c().createOscillator();
      o.type = "sawtooth";
      o.frequency.value = NOTE(n) * 2;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + 0.3);
    }
}

function kick(t: number, v = 0.95) {
  const o = c().createOscillator(), g = c().createGain();
  o.frequency.setValueAtTime(180, t);
  o.frequency.exponentialRampToValueAtTime(44, t + 0.09);
  g.gain.setValueAtTime(v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
  o.connect(g);
  out(g);
  o.start(t);
  o.stop(t + 0.38);
  noise(t, 0.006, "highpass", 3000, 3000, 0.3 * v);
  pump(t);
}

function e808(n: string, t: number, dur = 1, v = 0.6) {
  const f = NOTE(n);
  const o = c().createOscillator(), g = c().createGain();
  o.frequency.setValueAtTime(f * 2.2, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  g.gain.setValueAtTime(v, t);
  g.gain.setTargetAtTime(0.0001, t + dur * 0.4, dur * 0.25);
  o.connect(g).connect(drive());
  o.start(t);
  o.stop(t + dur + 0.6);
}

const hat = (t: number, v = 0.09, open = false) => noise(t, open ? 0.22 : 0.035, "highpass", 7600, 7600, v);
const crash = (t: number, v = 0.3) => noise(t, 2, "highpass", 4200, 3000, v, 0.002, 0.6);

function clap(t: number, v = 0.32) {
  const s = c().createBufferSource(), f = c().createBiquadFilter(), g = c().createGain();
  s.buffer = audio.noise()!;
  f.type = "bandpass";
  f.frequency.value = 1500;
  f.Q.value = 0.9;
  for (let k = 0; k < 3; k++) {
    g.gain.setValueAtTime(v, t + k * 0.011);
    g.gain.exponentialRampToValueAtTime(0.06, t + k * 0.011 + 0.009);
  }
  g.gain.setValueAtTime(v * 0.8, t + 0.033);
  g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
  s.connect(f).connect(g);
  out(g, 0.4);
  s.start(t, Math.random(), 0.3);
}

function riser(t: number, dur: number) {
  noise(t, dur, "bandpass", 300, 8000, 0.26, dur * 0.95, 0.3, 2);
  const o = c().createOscillator(), g = c().createGain();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(1100, t + dur);
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(0.04, t + dur);
  g.gain.setValueAtTime(0, t + dur);
  o.connect(g);
  out(g, 0.4);
  o.start(t);
  o.stop(t + dur + 0.01);
}

/* big cinematic hit: sub drop + crack + air + reverb tail */
function impact(t: number, v = 1) {
  const o = c().createOscillator(), g = c().createGain();
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(30, t + 1.2);
  g.gain.setValueAtTime(0.95 * v, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
  o.connect(g).connect(drive());
  o.start(t);
  o.stop(t + 1.9);
  noise(t, 0.08, "lowpass", 5000, 400, 0.7 * v, 0.001, 0.2);
  noise(t, 2.6, "bandpass", 2400, 300, 0.22 * v, 0.004, 0.9, 0.5);
  crash(t, 0.32 * v);
}

/* braam: detuned saws, filter opening, distorted, huge */
function braam(t: number, dur = 2.4) {
  const lp = c().createBiquadFilter(), g = c().createGain();
  lp.type = "lowpass";
  lp.Q.value = 4;
  lp.frequency.setValueAtTime(140, t);
  lp.frequency.exponentialRampToValueAtTime(2600, t + 0.22);
  lp.frequency.exponentialRampToValueAtTime(320, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.34, t + 0.04);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  lp.connect(g);
  g.connect(drive());
  const wet = c().createGain();
  wet.gain.value = 0.25;
  g.connect(wet).connect(audio.verb!);
  ["F1", "F2", "C3", "Ab2", "F3"].forEach((n, i) =>
    [-12, 11].forEach((det) => {
      const o = c().createOscillator();
      o.type = i % 2 ? "square" : "sawtooth";
      o.frequency.value = NOTE(n);
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.05);
    })
  );
}

/* "WOAH": a synthesized choir stab, formants gliding o → a, pitch scooping up */
function woah(t: number, v = 0.22, root = "F3") {
  const F = [[420, 800, 2600], [780, 1180, 2800]];
  const dur = 1.1;
  const sum = c().createGain();
  env(sum.gain, t, 0.05, v, dur);
  out(sum, 0.8);
  const formants = F[0].map((f0, i) => {
    const bp = c().createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = [9, 11, 14][i];
    bp.frequency.setValueAtTime(f0, t);
    bp.frequency.exponentialRampToValueAtTime(F[1][i], t + 0.38);
    const g = c().createGain();
    g.gain.value = [1, 0.6, 0.25][i];
    bp.connect(g).connect(sum);
    return bp;
  });
  const f = NOTE(root);
  [[1, 0], [1, 9], [1, -11], [2, 4], [0.5, 0]].forEach(([mul, det], k) => {
    const o = c().createOscillator(), vib = c().createOscillator(), vg = c().createGain();
    o.type = "sawtooth";
    o.frequency.setValueAtTime(f * mul * 0.84, t);
    o.frequency.exponentialRampToValueAtTime(f * mul, t + 0.16);
    o.detune.value = det;
    vib.frequency.value = 5 + k * 0.4;
    vg.gain.value = 6 * mul;
    vib.connect(vg).connect(o.frequency);
    formants.forEach((bp) => o.connect(bp));
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.1);
    vib.stop(t + dur + 0.1);
  });
  noise(t, 0.5, "bandpass", 900, 1400, 0.05, 0.05, 0.6, 1.2); // breath
}

/* reverse cymbal: swells up and cuts dead on the next downbeat */
function swell(t: number, dur: number) {
  const s = c().createBufferSource(), f = c().createBiquadFilter(), g = c().createGain();
  s.buffer = audio.noise()!;
  s.loop = true;
  f.type = "highpass";
  f.frequency.setValueAtTime(1200, t);
  f.frequency.exponentialRampToValueAtTime(5000, t + dur);
  g.gain.setValueAtTime(0.001, t);
  g.gain.exponentialRampToValueAtTime(0.32, t + dur);
  g.gain.setValueAtTime(0, t + dur);
  s.connect(f).connect(g);
  out(g, 0.5);
  s.start(t);
  s.stop(t + dur + 0.01);
}

const blip = (t: number, f: number, v = 0.05, type: OscillatorType = "square", d = 0.05) => {
  const o = c().createOscillator(), g = c().createGain();
  o.type = type;
  o.frequency.value = f;
  env(g.gain, t, 0.002, v, d);
  o.connect(g);
  out(g, 0.3);
  o.start(t);
  o.stop(t + d + 0.02);
};

/* analog film starting up: the gate clunks open, the motor spins up, sprockets clatter from a slow
   tick to 24 fps, the optical track hisses and crackles, then it all settles under the music */
function projector(t: number, dur = 3.2) {
  const ctx = c();
  // gate clunk + latch
  noise(t, 0.05, "lowpass", 1800, 300, 0.5, 0.001, 0.1);
  noise(t + 0.045, 0.02, "bandpass", 3200, 3200, 0.28, 0.001, 0, 3);
  // motor: low hum whose pitch rises as it reaches speed
  const m = ctx.createOscillator(), mf = ctx.createBiquadFilter(), mg = ctx.createGain();
  m.type = "sawtooth";
  m.frequency.setValueAtTime(22, t);
  m.frequency.exponentialRampToValueAtTime(96, t + 0.9);
  mf.type = "lowpass";
  mf.frequency.value = 420;
  mg.gain.setValueAtTime(0.0001, t);
  mg.gain.exponentialRampToValueAtTime(0.07, t + 0.5);
  mg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  m.connect(mf).connect(mg);
  out(mg, 0.05);
  m.start(t);
  m.stop(t + dur + 0.05);
  // sprocket clatter: clicks accelerating to 24/s, fading out
  let k = t + 0.12, rate = 5;
  while (k < t + dur) {
    const fade = 1 - (k - t) / dur;
    noise(k, 0.008, "bandpass", 2600 + Math.random() * 900, 2200, 0.16 * fade * fade, 0.0005, 0, 4);
    noise(k + 0.004, 0.012, "lowpass", 700, 400, 0.08 * fade, 0.0005);
    rate = Math.min(24, rate * 1.16);
    k += 1 / rate + (Math.random() - 0.5) * 0.004;
  }
  // optical-track hiss
  noise(t + 0.1, dur, "bandpass", 5200, 4200, 0.035, 0.25, 0, 0.6);
  // crackle and pops
  for (let i = 0; i < 26; i++) {
    const tt = t + 0.15 + Math.random() * dur * 0.9;
    noise(tt, 0.004 + Math.random() * 0.01, "highpass", 1500 + Math.random() * 4000, 1500, (0.05 + Math.random() * 0.12) * (1 - (tt - t) / dur), 0.0003);
  }
}

/* a hand-drawn explosion: charcoal-on-paper, not Hollywood. A soft low thump, then paper crumpling
   and chalk crumbling outward, a scribbly fizz, and stray grit pattering down after */
function kaboom(t: number, v = 1) {
  const ctx = c();
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(90, t);
  o.frequency.exponentialRampToValueAtTime(34, t + 0.5);
  env(g.gain, t, 0.004, 0.7 * v, 0.7);
  o.connect(g).connect(drive());
  o.start(t);
  o.stop(t + 0.8);
  // crumple: a cluster of short bandpassed crackles over ~0.6s
  for (let i = 0; i < 40; i++) {
    const tt = t + 0.01 + (i / 40) ** 1.6 * 0.6 + Math.random() * 0.02;
    noise(tt, 0.015 + Math.random() * 0.03, "bandpass", 900 + Math.random() * 2600, 600, (0.22 - i * 0.004) * v, 0.001, 0.25, 2.5);
  }
  // scribble fizz: a sweeping bandpass, like a pastel scrubbed fast across paper
  noise(t + 0.02, 0.5, "bandpass", 3600, 900, 0.12 * v, 0.01, 0.4, 3);
  noise(t, 0.12, "lowpass", 2400, 300, 0.45 * v, 0.001, 0.2);
  // grit settling
  for (let i = 0; i < 14; i++) {
    const tt = t + 0.5 + Math.random() * 0.9;
    noise(tt, 0.006, "highpass", 3000 + Math.random() * 3000, 3000, 0.06 * v * (1 - (tt - t - 0.5) / 1.1), 0.0005, 0.3);
  }
}

/* ---------- one-shot foley per frame ---------- */

/* t = the cut (audio time), len = frame length in steps, sd = this frame's step length (warped in ref
   mode), beat = the song's beat, q(x, div) = x snapped to the song's grid (div 2 = 8ths, 4 = 16ths).
   Landings use q() with the same formula the frame's visuals use (frames.tsx), so sound and picture hit together. */
type Q = (x: number, div?: number) => number;
function playFx(fx: Fx, t: number, len: number, sd: number, beat: number, q: Q) {
  const ctx = c();
  const end = t + len * sd;
  switch (fx) {
    case "boom": {
      impact(t, 1.1);
      ["F4", "C5", "F5"].forEach((n) => bell(n, t, 0.09, 2.4));
      break;
    }
    case "impact": return impact(t);
    case "projector": return projector(t);
    case "kaboom": return kaboom(t);
    case "woah": return woah(t);
    case "braam": return braam(t);
    case "thud": {
      // Flat: the slab slams down one beat after the cut and squashes the word (frames.tsx Flat, same time)
      const tt = q(t + beat, 2);
      noise(tt - 0.07, 0.07, "bandpass", 500, 2600, 0.14, 0.05); // air shoved ahead of the slab
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.setValueAtTime(150, tt);
      o.frequency.exponentialRampToValueAtTime(36, tt + 0.28);
      env(g.gain, tt, 0.002, 0.95, 0.55);
      o.connect(g).connect(drive());
      o.start(tt);
      o.stop(tt + 0.65);
      noise(tt, 0.2, "lowpass", 900, 150, 0.45);
      // the squish: a wet squelch falling in pitch as the word goes flat
      noise(tt + 0.004, 0.22, "bandpass", 1900, 220, 0.55, 0.003, 0, 4);
      const sq = ctx.createOscillator(), sg = ctx.createGain();
      sq.type = "triangle";
      sq.frequency.setValueAtTime(360, tt);
      sq.frequency.exponentialRampToValueAtTime(70, tt + 0.17);
      env(sg.gain, tt, 0.003, 0.22, 0.2);
      sq.connect(sg);
      out(sg, 0.1);
      sq.start(tt);
      sq.stop(tt + 0.3);
      // the slab lifting off again (keyframes: 0.3–0.6s after the hit)
      noise(tt + 0.32, 0.25, "bandpass", 1800, 500, 0.08, 0.08);
      return;
    }
    case "swell": return swell(t + sd * (len - 8), sd * 8);
    case "count": {
      // blips thin out as the number decelerates (same ease as the display), slam on the beat it lands on
      const land = q(t + 2 * beat, 2);
      for (let i = 0; i < 18; i++) blip(t + (1 - (1 - i / 18) ** (1 / 3)) * (land - t), 1400 + i * 80, 0.025, "triangle", 0.02);
      impact(land, 0.45);
      return;
    }
    case "tap":
      // a fingertip on every beat while the frame lasts (Tap in frames.tsx)
      for (let k = 0; k < 4; k++) {
        const tt = k === 0 ? t : q(t + k * beat, 2);
        if (tt > end - 0.03) break;
        noise(tt, 0.012, "highpass", 3500, 3500, 0.5);
        blip(tt, 1100, 0.18, "sine", 0.06);
        blip(tt + 0.005, 330, 0.25, "sine", 0.12);
      }
      return;
    case "boing": {
      // the list flings (whoosh on the cut), overshoots the end on the grid, and the rubber band twangs
      noise(t, 0.3, "bandpass", 3200, 500, 0.14, 0.01, 0.2, 1.2);
      const tt = q(t + 1.5 * beat, 2);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = "triangle";
      const f = o.frequency;
      f.setValueAtTime(520, tt);
      [[150, 0.08], [380, 0.17], [210, 0.26], [300, 0.35], [250, 0.45], [270, 0.6]].forEach(([v, d]) => f.exponentialRampToValueAtTime(v, tt + d));
      env(g.gain, tt, 0.004, 0.28, 0.7);
      o.connect(g);
      out(g, 0.3);
      o.start(tt);
      o.stop(tt + 0.8);
      return;
    }
    case "swipe": {
      // the word whips in from the right and lands on the next 8th (Swipe in frames.tsx)
      const land = q(t + beat / 2, 2), d = land - t;
      const s = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
      s.buffer = audio.noise()!;
      bp.type = "bandpass";
      bp.Q.value = 1.6;
      bp.frequency.setValueAtTime(500, t);
      bp.frequency.exponentialRampToValueAtTime(5000, t + d * 0.75);
      p.pan.setValueAtTime(1, t);
      p.pan.linearRampToValueAtTime(-1, land);
      env(g.gain, t, d * 0.3, 0.5, d * 0.9);
      s.connect(bp).connect(g).connect(p);
      out(p, 0.4);
      s.start(t, 0, d + 0.3);
      blip(land, 180, 0.3, "sine", 0.15);
      return;
    }
    case "buzz":
      // core-haptics-style transients on the song's 32nds, accented on its beats (Haptics buzzes on the same beats)
      for (let tt = q(t, 8), i = 0; tt < end && i < 256; tt += beat / 8, i++) {
        const acc = Math.abs(tt - q(tt, 1)) < 0.004;
        blip(tt, acc ? 160 : 210, acc ? 0.3 : 0.08, "sine", acc ? 0.05 : 0.018);
      }
      return;
    case "glitch":
      for (let tt = q(t, 8), i = 0; tt < end && i < 256; tt += beat / 8, i++) if (Math.random() < 0.6) blip(tt, 200 + Math.random() * 3000, 0.03, "square", 0.015 + Math.random() * 0.03);
      return;
    case "thin": {
      // THE SAME: a tick per typed letter, a stab when the wall flips pink, a falling gliss + hit when it cuts to
      // one line. Same ticks as useTick(12) in Same: step k of the frame, snapped to the grid
      for (let i = 0; i < 7; i++) blip(q(t + i * sd, 8), 900 + i * 140, 0.04, "square", 0.035);
      impact(q(t + 7 * sd, 8), 0.35);
      const tt = q(t + 12 * sd, 8);
      for (let i = 0; i < 8; i++) blip(tt + i * 0.012, 2400 - i * 220, 0.05, "triangle", 0.05);
      impact(tt, 0.6);
      return;
    }
    case "type": {
      // TypeOn "2025.": a key per letter (5), a stab when the colours flip (tick 6)
      for (let i = 0; i < 5; i++) {
        const tt = q(t + i * sd, 8);
        noise(tt, 0.015, "highpass", 4000, 4000, 0.35);
        blip(tt, 700 + i * 90, 0.05, "square", 0.03);
      }
      const fl = q(t + 6 * sd, 8);
      impact(fl, 0.3);
      blip(fl, NOTE("F5"), 0.1, "square", 0.06);
      return;
    }
    case "maze": {
      // Maze search: a tick per explored step on the 32nds while the cells light up, then the found path as a rising run
      const done = q(t + 8 * sd, 2);
      for (let tt = q(t, 8), i = 0; tt < done - 0.01 && i < 64; tt += beat / 8, i++) blip(tt, 520 + i * 35, 0.03, "triangle", 0.025);
      const run = Math.max(beat / 2, 4 * sd);
      for (let i = 0; i < 8; i++) blip(done + (i * run) / 8, NOTE(PENTA[i + 2]), 0.12, "triangle", 0.05);
      return;
    }
    case "pinch": {
      // Pinch: two fingertips land on the cut, squeeze in on the next beat, spread on the one after.
      // Mixed at the tap/swipe level so it reads over the reference track
      const glide = (tt: number, f0: number, f1: number, d: number, v: number, type: OscillatorType = "triangle") => {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type;
        o.frequency.setValueAtTime(f0, tt);
        o.frequency.exponentialRampToValueAtTime(f1, tt + d);
        env(g.gain, tt, 0.006, v, d);
        o.connect(g);
        out(g, 0.35);
        o.start(tt);
        o.stop(tt + d + 0.05);
      };
      // two fingertips, a hair apart (same click as Tap)
      [0, 0.03].forEach((o, i) => {
        noise(t + o, 0.012, "highpass", 3500, 3500, 0.5);
        blip(t + o, 1100 + i * 160, 0.18, "sine", 0.06);
        blip(t + o + 0.005, 330 + i * 40, 0.25, "sine", 0.12);
      });
      const t1 = q(t + beat, 2), t2 = q(t + 2 * beat, 2);
      if (t1 < end - 0.03) {
        // squeeze: a rubbery squeak falling in pitch + a squish, ending in a soft low knock as it bottoms out
        glide(t1, 1100, 320, 0.18, 0.3);
        glide(t1, 2200, 640, 0.14, 0.08, "sine");
        noise(t1, 0.2, "bandpass", 2600, 500, 0.4, 0.004, 0, 3);
        blip(t1 + 0.17, 140, 0.3, "sine", 0.1);
      }
      if (t2 < end - 0.03) {
        // spread: a rising stretch + whoosh, then it pops past full size
        glide(t2, 320, 1400, 0.2, 0.3);
        noise(t2, 0.22, "bandpass", 700, 4500, 0.35, 0.02, 0, 2);
        blip(t2 + 0.2, 200, 0.4, "sine", 0.15);
        noise(t2 + 0.2, 0.03, "highpass", 2500, 2500, 0.35);
      }
      return;
    }
    case "burst": {
      // Collide: the two words hit (tick 8 of the frame, on the grid) and burst into stars
      const tt = q(t + 8 * sd, 8);
      impact(tt, 0.4);
      for (let i = 0; i < 10; i++) blip(tt + i * 0.018, NOTE(PENTA[10 - i]), 0.08, "triangle", 0.035);
      return;
    }
    case "shing": {
      // struck metal: inharmonic FM partials + a shimmering sweep, long and clean
      [[NOTE("F5"), 1.41, 0.11], [NOTE("C6"), 2.76, 0.07], [NOTE("F6"), 1.73, 0.05], [NOTE("Ab6"), 3.1, 0.035]].forEach(([f, r, v]) => {
        const car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
        car.frequency.value = f;
        mod.frequency.value = f * r;
        mg.gain.setValueAtTime(f * 2.2, t);
        mg.gain.exponentialRampToValueAtTime(f * 0.2, t + 1.6);
        mod.connect(mg).connect(car.frequency);
        car.connect(g);
        env(g.gain, t, 0.002, v, 2.6);
        out(g, 0.9);
        car.start(t); mod.start(t); car.stop(t + 2.7); mod.stop(t + 2.7);
      });
      noise(t, 1.4, "highpass", 6000, 12000, 0.12, 0.004, 0.8);
      noise(t, 1.6, "bandpass", 9000, 2500, 0.05, 0.3, 0.9, 6);
      return;
    }
    case "blips":
      // sparkle on the song's 32nds through the first beat (Pixel's squares pop on the same grid)
      for (let i = 0; i < 20; i++) blip(q(t, 8) + ((Math.random() * 8) | 0) * (beat / 8) + i * 0.002, NOTE(PENTA[(Math.random() * PENTA.length) | 0]), 0.04, "square", 0.04);
      return;
  }
}

/* ---------- arrangement ---------- */

/** hdr: brightness as a multiple of SDR white, used only on HDR displays (1 = plain flash) */
type Flash = (color: string, delayMs: number, ms?: number, hdr?: number) => void;
const COLORS = ["#ffffff", "#ff86cf", "#ff4a1c", "#5f8cff", "#e9ff4a"];

function voice(sec: Sec, l: number, L: number, t: number, flash: Flash, delay: number) {
  const bar = Math.floor(l / 16) % 4, b = l % 16;
  const pulse = () => l % 8 === 0 && bell("F4", t, 0.12, 1.7);
  const padBar = (cut: number, v?: number) => b === 0 && pad(CHORDS[bar], t, 16 * STEP, cut, v);
  const col = (k: number) => COLORS[k % COLORS.length];
  switch (sec) {
    case "a":
      padBar(700, 0.035);
      pulse();
      if (l >= 16 && MEL_A[l % 32]) bell(MEL_A[l % 32], t, 0.1);
      if (l >= 32 && l % 16 === 8) hat(t, 0.05, true);
      break;
    case "b":
      padBar(1000);
      pulse();
      if (MEL_A[l % 32]) bell(MEL_A[l % 32], t, 0.1);
      if ([0, 7, 10].includes(b)) kick(t);
      if (b === 0 || b === 10) e808(ROOTS[bar], t, b === 0 ? 1.1 : 0.6);
      if (b === 8) {
        clap(t);
        flash(col(bar + 1), delay);
      }
      if (l % 2 === 0) hat(t, b % 4 === 0 ? 0.1 : 0.07);
      if (bar % 2 === 1 && b >= 12) {
        hat(t, 0.06);
        hat(t + STEP / 2, 0.05);
      }
      if (bar % 2 === 0 && b === 14) hat(t, 0.06, true);
      break;
    case "brk":
      if (l === 0) pad(["Db3", "Ab3", "C4", "F4"], t, L * STEP, 420, 0.07);
      if (l % 8 === 0) kick(t, 0.4);
      if (l % 8 === 3) kick(t, 0.22);
      if (l >= 8 && l % 2 === 0) hat(t, 0.04);
      if (l % 16 === 12) bell("Ab5", t, 0.05, 2.5);
      break;
    case "up": {
      const r = L - 16;
      padBar(1400);
      pulse();
      if (l < r) {
        if (MEL_A[l % 32]) bell(MEL_A[l % 32], t, 0.1);
        if (l % 2 === 0) hat(t, 0.07);
        if (b === 8) clap(t, 0.25);
        if (b === 0 || b === 10) kick(t, 0.7);
        // A* thinking: an arpeggio climbing through the maze section
        if (l >= 8 && l < 24) bell(PENTA[(l - 8) % PENTA.length], t, 0.06, 0.5);
      }
      if (l === r) riser(t, 16 * STEP);
      if (l >= r && l < L - 8 && l % 2 === 0) {
        clap(t, 0.1 + (l - r) * 0.025);
        if (l % 4 === 0) flash(col(l), delay, 50);
      }
      if (l >= L - 8 && l < L - 1) {
        clap(t, 0.25 + (l - (L - 8)) * 0.03);
        kick(t, 0.3 + (l - (L - 8)) * 0.08);
        // the last stretch of the build climbs into HDR headroom
        if (l % 2 === 0) flash(col(l), delay, 45, 1.5 + (l - (L - 8)) * 0.6);
      }
      break;
    }
    case "drop":
      if (l === 0) {
        crash(t, 0.45);
        flash("#ffffff", delay, 90, 8);
      }
      padBar(2600, 0.05);
      pulse();
      if (MEL_B[l % 32]) {
        bell(MEL_B[l % 32], t, 0.11);
        if (l % 4 === 0) bell(MEL_B[l % 32].replace(/\d$/, (d) => String(+d + 1)), t, 0.035, 1);
      }
      if ([0, 3, 6, 10, 12].includes(b)) stab(CHORDS[bar], t);
      if ([0, 7, 10, 14].includes(b)) kick(t, 1);
      if ([0, 7, 10].includes(b)) e808(ROOTS[bar], t, b === 0 ? 1 : 0.5, 0.65);
      if (b === 4 || b === 12) {
        clap(t, 0.36);
        flash(col(l / 4), delay, 55, l % 32 === 28 ? 4 : 1);
      }
      hat(t, l % 2 === 0 ? 0.08 : 0.045);
      if (b >= 14) hat(t + STEP / 2, 0.05);
      break;
    case "end":
      if (l === 0) {
        flash("#ffffff", delay, 90, 8);
        kick(t);
        e808("Db2", t, 2.6, 0.7);
        pad(CHORDS[0], t, 2.6, 1800, 0.06);
        ["Ab5", "C6", "F6"].forEach((n) => bell(n, t, 0.08, 3));
      }
      break;
  }
}

/* the post-intro groove: same key and tempo, thinner, flashes every half bar */
function groove(l: number, t: number, pulse: (k: number) => void) {
  const bar = Math.floor(l / 16) % 4, b = l % 16;
  if (l % 8 === 0) pulse(l / 8);
  if (!audio.ctx || !audio.bus) return;
  if (b === 0) pad(CHORDS[bar], t, 16 * STEP, 900, 0.035);
  if (b === 0 || b === 8) kick(t, 0.6);
  if (b === 0) e808(ROOTS[bar], t, 1, 0.45);
  if (b === 8 && bar % 2 === 1) clap(t, 0.18);
  if (l % 4 === 2) hat(t, 0.05);
  if (l >= 32 && MEL_A[l % 32]) bell(MEL_A[l % 32], t, 0.06);
}

/* play the intro track (public/_local, committed and deployed) in place of the procedural score.
   On by default; ?ref=0 turns it off, ?ref back on. Offset lines its beat
   grid up with step 0 of the intro. */
const REF_URL = "/_local/ref-score.m4a", MAP_URL = "/_local/ref-map.json";
/* ref-map.json (made offline from the reference): t0 = where step 0 sits in the track, cues = the track
   time of every frame boundary (each snapped to a real cut/hit), flashes = the original edit's strobes,
   kicks and big hits. In ref mode the step clock is warped so every cue lands exactly on its time. */
type RefFlash = { t: number; k: "strobe" | "kick" | "hit" };
/* grid = the track's beat (track time of one beat + its length), fitted offline; cues and kicks are snapped to its 16ths */
type RefMap = { t0: number; cues: number[]; flashes: RefFlash[]; grid?: { t0: number; beat: number } };
let refBuf: AudioBuffer | null | undefined, refMap: RefMap | null = null, refSrc: { src: AudioBufferSourceNode; g: GainNode; end: number } | null = null;
export const refMode = () => {
  if (typeof window === "undefined") return false;
  const q = new URLSearchParams(location.search).get("ref");
  try {
    if (q === "0") localStorage.setItem("hunor:ref", "0");
    else if (q !== null) localStorage.removeItem("hunor:ref");
    return localStorage.getItem("hunor:ref") !== "0";
  } catch {
    return q !== "0";
  }
};
const loadRef = async () => {
  if (refBuf !== undefined || !audio.ctx) return refBuf;
  try {
    const [bytes, m] = await (refFetch ??= prefetchRef());
    refMap = m;
    refBuf = bytes && m ? await audio.ctx.decodeAudioData(bytes) : null;
  } catch {
    refBuf = null;
  }
  if (!refBuf) console.warn("[ref] no reference track at", REF_URL);
  return refBuf;
};
let refFetch: Promise<[ArrayBuffer | null, RefMap | null]> | undefined;
const prefetchRef = () =>
  Promise.all([
    fetch(REF_URL).then((r) => (r.ok ? r.arrayBuffer() : null)),
    fetch(MAP_URL).then((r) => (r.ok ? r.json() : null)),
  ]);
/* grab the track's bytes early (before the tap) so ref mode starts without a gap */
export const prefetchRefIfOn = () => {
  if (refMode()) refFetch ??= prefetchRef();
};
let foley: Sink | null = null;
const foleySink = () => {
  if (!foley || foley.dry.context !== c()) {
    const dry = c().createGain(), wet = c().createGain();
    dry.gain.value = wet.gain.value = 0.7;
    dry.connect(audio.bus!);
    wet.connect(audio.verb!);
    foley = { dry, wet };
  }
  return foley;
};
const muted = () => {
  const dry = c().createGain(), wet = c().createGain();
  dry.gain.value = wet.gain.value = 0;
  dry.connect(audio.bus!);
  wet.connect(audio.verb!);
  return { dry, wet };
};
const stopRef = (sec = 0.05) => {
  const r = refSrc;
  refSrc = null;
  if (!r || !audio.ctx) return;
  const t = audio.ctx.currentTime;
  r.g.gain.cancelScheduledValues(t);
  r.g.gain.setValueAtTime(r.g.gain.value, t);
  r.g.gain.linearRampToValueAtTime(0, t + sec);
  r.src.stop(t + sec + 0.05);
};

class Music {
  cues: Cue[] = [];
  step = 0;
  next = 0;
  total = 0;
  timer: ReturnType<typeof setInterval> | undefined;
  running = false;
  onCue?: (idx: number, delayMs: number, at: number, stepDur: number) => void;
  onEnd?: (delayMs: number) => void;
  onFlash?: Flash;
  onBeat?: (delayMs: number) => void;
  /** post-intro groove: fires every half bar, k counts up from 0 */
  onPulse?: (k: number, delayMs: number) => void;
  looping = false;
  /** seconds per step right now: STEP normally, the warped step length in ref mode */
  stepDur = STEP;
  private warp: { base: number; map: RefMap; fi: number; kick: number } | null = null;
  /* when the current frame becomes visible, on the music clock (audio time + output latency) */
  frameAt = 0;
  /** when the first cut becomes visible, on the visual clock; the intro video's time 0 (null until it's scheduled) */
  introAt: number | null = null;
  /** the song's beat in seconds (126 bpm; fitted from the track in ref mode) */
  gridBeat = STEP * 4;
  private g0 = 0; // audio time of one beat of the song

  /* x (audio time) snapped to the nearest line of the song's grid: div 1 = beats, 2 = 8ths, 4 = 16ths */
  snapA(x: number, div = 4) {
    const d = this.gridBeat / div;
    return this.g0 + Math.round((x - this.g0) / d) * d;
  }
  /** the same on the visual clock (audio time + output latency, like frameAt and now()-based timing) */
  snap(x: number, div = 4) {
    const l = this.latency();
    return this.snapA(x - l, div) + l;
  }
  /** when the frame on screen started, on the visual clock (falls back to now outside a cue) */
  frameStart() {
    const n = this.now();
    return this.frameAt && Math.abs(n - this.frameAt) < 0.25 ? this.frameAt : n;
  }

  /* the final hit as the intro cuts into the site */
  finale() {
    this.stop();
    if (!audio.ctx || !audio.bus) return;
    const t = audio.ctx.currentTime + 0.01;
    impact(t, 1.2);
    woah(t, 0.24);
    kick(t);
    e808("Db2", t, 2.8, 0.7);
    pad(CHORDS[0], t, 2.6, 1800, 0.06);
    ["Ab5", "C6", "F6"].forEach((n) => bell(n, t, 0.08, 3));
  }
  now() {
    return audio.ctx ? audio.ctx.currentTime : performance.now() / 1000;
  }
  /* how late the speakers are behind the audio clock; visuals wait this long so they land with the sound */
  latency() {
    const c = audio.ctx;
    return c ? (c.outputLatency || 0) + (c.baseLatency || 0) : 0;
  }
  /* a calmer loop under the site after the intro, until fadeOut() */
  loop() {
    if (!audio.ctx || !audio.bus) return;
    this.fadeOut(0.05, true);
    const dry = c().createGain(), wet = c().createGain();
    dry.connect(audio.bus);
    wet.connect(audio.verb!);
    sink = { dry, wet };
    this.looping = true;
    this.warp = null;
    this.stepDur = STEP;
    this.cues = [];
    this.total = Infinity;
    this.step = 0;
    this.next = this.now() + 8 * STEP; // half a bar after the finale hit
    if (refSrc) this.next = Math.max(this.next, refSrc.end); // ref mode: groove starts when the track has rung out
    this.g0 = this.next;
    this.gridBeat = STEP * 4;
    this.running = true;
    this.timer = setInterval(() => this.pump(), 25);
  }
  fadeOut(sec = 1.6, keepRef = false) {
    if (this.looping) this.stop();
    if (!keepRef && (this.looping || sec <= 0.1)) stopRef(sec);
    this.looping = false;
    const s = sink;
    sink = null;
    if (!s || !audio.ctx) return;
    const t = audio.ctx.currentTime;
    [s.dry, s.wet].forEach((g) => {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + sec);
    });
    setTimeout(() => (s.dry.disconnect(), s.wet.disconnect()), sec * 1000 + 3000);
  }
  start(cues: Cue[]) {
    this.fadeOut(0.05);
    this.stop();
    this.introAt = null;
    this.warp = null;
    this.stepDur = STEP;
    if (refMode() && audio.ctx) {
      // ref mode: load the track + map first (first time only, ~100ms), then start in sync with it
      sink = muted();
      const generation = this.generation;
      loadRef().then(() => {
        if (generation !== this.generation) return;
        if (!refBuf || !refMap || !audio.ctx) {
          sink = null;
          return this.begin(cues);
        }
        this.begin(cues, false); // pump only once the warp is set, so no step is voiced for the muted score
        const src = audio.ctx.createBufferSource(), g = audio.ctx.createGain();
        src.buffer = refBuf;
        src.connect(g).connect(audio.bus!);
        src.start(this.next, refMap.t0);
        refSrc = { src, g, end: this.next + refBuf.duration - refMap.t0 };
        this.warp = { base: this.next, map: refMap, fi: 0, kick: 0 };
        this.stepDur = this.warpDur(0);
        if (refMap.grid) {
          this.g0 = this.next - refMap.t0 + refMap.grid.t0;
          this.gridBeat = refMap.grid.beat;
        }
        this.pump();
      });
      return;
    }
    this.begin(cues);
  }
  private begin(cues: Cue[], pumpNow = true) {
    this.cues = cues;
    const last = cues[cues.length - 1];
    this.total = last.start + last.len;
    this.step = 0;
    this.next = this.now() + 0.05;
    this.g0 = this.next; // step 0 is a downbeat of the score
    this.gridBeat = STEP * 4;
    this.running = true;
    this.timer = setInterval(() => this.pump(), 25);
    if (pumpNow) this.pump();
  }
  /* warped clock: time of a step relative to step 0, interpolated inside its cue */
  private warpAt(step: number) {
    const w = this.warp!, ci = this.cues.findIndex((q) => step < q.start + q.len);
    if (ci < 0) return this.edge(this.cues.length) - w.map.t0;
    const q = this.cues[ci], a = this.edge(ci), b = this.edge(ci + 1);
    return a + ((step - q.start) / q.len) * (b - a) - w.map.t0;
  }
  /* track time where cue k starts; cues past the end of the map run at the normal tempo */
  private edge(k: number): number {
    const m = this.warp!.map.cues;
    if (k < m.length) return m[k];
    return this.edge(k - 1) + this.cues[k - 1].len * STEP;
  }
  private warpDur(step: number) {
    return this.warpAt(step + 1) - this.warpAt(step);
  }
  seek(step: number) {
    if (!this.running) return;
    this.step = Math.max(0, Math.min(step, this.total));
    this.next = this.now() + 0.02;
    this.pump();
  }
  private generation = 0;
  stop() {
    this.generation++;
    this.running = false;
    clearInterval(this.timer);
  }
  private pump() {
    const ahead = this.now() + 0.15;
    while (this.running && this.next < ahead) {
      this.play(this.step, this.next);
      this.step++;
      this.next = this.warp ? this.warp.base + this.warpAt(this.step) : this.next + STEP;
    }
    if (this.warp) this.refFlashes(ahead);
  }
  /* ref mode: flash exactly on the original edit's strobes, kicks and big hits */
  private refFlashes(ahead: number) {
    const w = this.warp!, fl = w.map.flashes;
    while (w.fi < fl.length && w.base + fl[w.fi].t - w.map.t0 < ahead) {
      const f = fl[w.fi++];
      if (f.k !== "hit" && fl[w.fi]?.k === "hit" && Math.abs(fl[w.fi].t - f.t) < 0.03) continue; // a hit wins over a kick at the same time
      const raw = (w.base + f.t - w.map.t0 + this.latency() - this.now()) * 1000;
      if (raw < -90) continue; // the main thread stalled past it: skip, don't fire a backlog of strobes
      const delay = Math.max(0, raw);
      if (f.k === "hit") this.onFlash?.("#ffffff", delay, 90, 6);
      else if (f.k === "kick") {
        const hot = w.kick++ % 2 === 1;
        this.onFlash?.(hot ? "#ff4a1c" : "#ff86cf", delay, 70, hot ? 3 : 1);
        this.onBeat?.(delay);
      } else this.onFlash?.(COLORS[w.fi % COLORS.length], delay, 45);
    }
  }
  private play(step: number, t: number) {
    const lat = this.latency();
    const delay = Math.max(0, (t + lat - this.now()) * 1000);
    if (this.looping) return groove(step, t, (k) => this.onPulse?.(k, delay));
    if (step >= this.total) {
      this.stop();
      this.onEnd?.(delay);
      return;
    }
    const cues = this.cues;
    const ci = cues.findIndex((q) => step >= q.start && step < q.start + q.len);
    if (ci < 0) return;
    const cue = cues[ci];
    const sec = cue.sec;
    let a = ci, z = ci;
    while (a > 0 && cues[a - 1].sec === sec) a--;
    while (z < cues.length - 1 && cues[z + 1].sec === sec) z++;
    const s0 = cues[a].start, l = step - s0;
    if (cue.start === step) {
      const at = t + lat;
      if (ci === 0) this.introAt = at;
      this.onCue?.(ci, delay, at, this.warp ? this.warpDur(step) : STEP);
    }
    if (sec === "drop" && l % 4 === 0 && !this.warp) this.onBeat?.(delay);
    const ok = !!(audio.ctx && audio.bus);
    const late = t < this.now() - 0.05; // scheduled after a main-thread stall: its moment has passed
    if (ok && !late && cue.start === step && cue.fx) {
      const sd = this.warp ? this.warpDur(step) : STEP, q = (x: number, div = 4) => this.snapA(x, div);
      const prev = sink;
      if (this.warp) sink = foleySink(); // ref mode: sink is the muted score; foley gets its own audible fader
      cue.fx.forEach((f) => (!this.warp || FOLEY.has(f)) && playFx(f, t, cue.len, sd, this.gridBeat, q));
      sink = prev;
    }
    // ref mode plays the track; the procedural score would only go into a muted sink, so don't build it
    if (ok) {
      if (!late && !this.warp) voice(sec, l, cues[z].start + cues[z].len - s0, t, (col, d, ms, h) => !this.warp && this.onFlash?.(col, d, ms, h), delay);
    } else if (sec === "drop" && l % 8 === 4) this.onFlash?.(COLORS[(l / 4) % 5], delay, 55);
  }
}

export const music = new Music();
