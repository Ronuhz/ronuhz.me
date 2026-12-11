/* Shared WebAudio core: one context, a master bus (compressor) and a reverb send.
   Nothing plays until the user taps (autoplay rules). */

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let bus: GainNode | null = null; // everything dry goes here
let verb: GainNode | null = null; // reverb send input
let noise: AudioBuffer | null = null;
let muted = false;
const subs = new Set<(m: boolean) => void>();

const impulse = (c: AudioContext, secs = 2.8) => {
  const len = c.sampleRate * secs;
  const b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return b;
};

export const audio = {
  unlock() {
    try {
      if (!ac) {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ac = new Ctor();
        master = ac.createGain();
        master.gain.value = muted ? 0 : 0.85;
        const comp = ac.createDynamicsCompressor();
        comp.threshold.value = -14;
        comp.ratio.value = 4;
        comp.attack.value = 0.004;
        comp.release.value = 0.18;
        bus = ac.createGain();
        bus.connect(comp);
        const conv = ac.createConvolver();
        conv.buffer = impulse(ac);
        verb = ac.createGain();
        verb.gain.value = 0.5;
        verb.connect(conv);
        conv.connect(comp);
        comp.connect(master);
        master.connect(ac.destination);
      }
      void ac.resume();
    } catch {
      ac = null;
    }
  },
  get ctx() {
    return ac;
  },
  get bus() {
    return bus;
  },
  get verb() {
    return verb;
  },
  get muted() {
    return muted;
  },
  noise() {
    if (!ac) return null;
    if (!noise) {
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noise;
  },
  setMuted(m: boolean) {
    muted = m;
    if (master && ac) master.gain.setTargetAtTime(m ? 0 : 0.85, ac.currentTime, 0.08);
    subs.forEach((f) => f(m));
  },
  subscribe(f: (m: boolean) => void) {
    subs.add(f);
    return () => void subs.delete(f);
  },
};

/* Karplus-Strong: a burst of noise going round a delay line one period long, losing its highs each lap.
   secs = time to fade by 60 dB, bright 0..1 = how much of the burst's top end gets in */
const pluckBuffer = (c: AudioContext, f: number, secs: number, bright: number) => {
  const sr = c.sampleRate, P = Math.max(2, Math.round(sr / f - 0.5)), len = Math.ceil(sr * secs);
  const b = c.createBuffer(1, len, sr), d = b.getChannelData(0);
  const loss = 0.001 ** (1 / (f * secs));
  let lp = 0, peak = 0;
  for (let i = 0; i < len; i++) {
    if (i < P) lp = d[i] = lp + (Math.random() * 2 - 1 - lp) * bright;
    else d[i] = loss * 0.5 * (d[i - P] + (i > P ? d[i - P - 1] : 0));
    peak = Math.max(peak, Math.abs(d[i]));
  }
  for (let i = 0; i < len; i++) d[i] *= (1 / (peak || 1)) * Math.min(1, i / 40, (len - i) / 400);
  return b;
};

/* one-shot UI sounds */
export const sfx = {
  unlock: () => audio.unlock(),
  get muted() {
    return audio.muted;
  },
  setMuted: (m: boolean) => audio.setMuted(m),
  subscribe: (f: (m: boolean) => void) => audio.subscribe(f),
  thump(v = 0.6) {
    const c = audio.ctx;
    if (!c || !audio.bus) return;
    const t = c.currentTime;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.28);
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g).connect(audio.bus);
    o.start(t);
    o.stop(t + 0.45);
  },
  tick(v = 0.06) {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = n;
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 2400;
    const g = c.createGain();
    g.gain.setValueAtTime(v, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.03);
    s.connect(hp).connect(g).connect(audio.bus);
    s.start(t, Math.random() * 1.5, 0.04);
  },
  whoosh() {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus || !audio.verb) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = n;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 1.4;
    bp.frequency.setValueAtTime(260, t);
    bp.frequency.exponentialRampToValueAtTime(4200, t + 0.55);
    const g = c.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(0.4, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.75);
    s.connect(bp).connect(g);
    g.connect(audio.bus);
    g.connect(audio.verb);
    s.start(t, 0, 0.8);
  },
  /* hand-drawn "blup": a little rising bubble pop + a dry pastel scratch, for words drawn onto plates.
     k picks the note (F minor pentatonic, the track's key) so a phrase plays a tiny melody. */
  blup(k = 0, v = 0.22) {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus || !audio.verb) return;
    const t = c.currentTime + 0.005;
    const semis = [0, 3, 5, 7, 10, 12][k % 6];
    const f = 349.23 * 2 ** (semis / 12); // F4
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f * 0.55, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.05);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.14);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g);
    g.connect(audio.bus);
    const wet = c.createGain();
    wet.gain.value = 0.25;
    g.connect(wet).connect(audio.verb);
    o.start(t);
    o.stop(t + 0.2);
    // the chalk scratch
    const s = c.createBufferSource();
    s.buffer = n;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 3200;
    bp.Q.value = 0.9;
    const sg = c.createGain();
    sg.gain.setValueAtTime(v * 0.35, t);
    sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    s.connect(bp).connect(sg).connect(audio.bus);
    s.start(t, Math.random() * 1.5, 0.08);
  },
  /* tape: a dry paper/vinyl tear, a crackle of short noise grains, then the two ends flapping */
  rip(v = 0.5) {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus) return;
    const t = c.currentTime;
    for (let i = 0; i < 14; i++) {
      const tt = t + i * 0.011 + Math.random() * 0.006;
      const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
      s.buffer = n;
      bp.type = "bandpass";
      bp.frequency.value = 1800 + Math.random() * 3800;
      bp.Q.value = 1.2;
      g.gain.setValueAtTime(v * (1 - i / 18), tt);
      g.gain.exponentialRampToValueAtTime(0.0005, tt + 0.03);
      s.connect(bp).connect(g).connect(audio.bus);
      s.start(tt, Math.random() * 1.5, 0.04);
    }
    const s = c.createBufferSource(), lp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = n;
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(900, t + 0.12);
    lp.frequency.exponentialRampToValueAtTime(200, t + 0.5);
    g.gain.setValueAtTime(0.0001, t + 0.1);
    g.gain.exponentialRampToValueAtTime(v * 0.5, t + 0.13);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    s.connect(lp).connect(g).connect(audio.bus);
    s.start(t + 0.1, Math.random(), 0.45);
  },
  /* tape: a fingertip landing on it, dry and short */
  pat(v = 0.16) {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus) return;
    const t = c.currentTime;
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = n;
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1900, t);
    bp.frequency.exponentialRampToValueAtTime(700, t + 0.03);
    bp.Q.value = 0.8;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0004, t + 0.04);
    s.connect(bp).connect(g).connect(audio.bus);
    s.start(t, Math.random() * 1.5, 0.05);
  },
  /* tape: one creak of a tightening band (k 0..1) */
  creak(k = 0.5) {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus) return;
    const t = c.currentTime;
    const s = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = n;
    bp.type = "bandpass";
    bp.frequency.value = 500 + 1500 * k * k;
    bp.Q.value = 9;
    g.gain.setValueAtTime(0.1 + 0.22 * k, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + 0.045);
    s.connect(bp).connect(g).connect(audio.bus);
    s.start(t, Math.random() * 1.5, 0.06);
  },
  /* tape: plucked like a band (a Karplus-Strong string, so it has a real attack and dies away like one).
     k 0..1 is how far it was pulled: a click is a short muted note, a hard pull rings and slaps.
     at 0..1 is where along the tape: the note, from F minor pentatonic. The back tape sits a fourth up. */
  pluck(k = 0, at = 0.5, tape = 0) {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus || !audio.verb) return;
    const t = c.currentTime;
    const semis = [0, 3, 5, 7, 10, 12, 15, 17][Math.max(0, Math.min(7, Math.floor(at * 8)))] + (tape ? 5 : 0);
    const f = 174.61 * 2 ** (semis / 12); // F3
    const buf = pluckBuffer(c, f, 0.22 + 0.75 * k, 0.3 + 0.5 * k);
    const s = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain();
    s.buffer = buf;
    s.playbackRate.setValueAtTime(1 + 0.02 + 0.1 * k, t); // starts sharp, settles as the band goes slack
    s.playbackRate.exponentialRampToValueAtTime(1, t + 0.09);
    hp.type = "highpass";
    hp.frequency.value = 130; // keeps the boom out
    g.gain.value = 0.2 + 0.2 * k;
    s.connect(hp).connect(g);
    g.connect(audio.bus);
    const w = c.createGain();
    w.gain.value = 0.1 + 0.15 * k;
    g.connect(w).connect(audio.verb);
    s.start(t);
    if (k > 0.1) this.pat(0.12 + 0.3 * k); // the slap of it snapping flat
  },
  /* tape: a fresh roll unrolling across */
  unroll() {
    const c = audio.ctx;
    const n = audio.noise();
    if (!c || !n || !audio.bus) return;
    const t = c.currentTime;
    for (let i = 0; i < 16; i++) {
      const tt = t + i * 0.035;
      const s = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain();
      s.buffer = n;
      hp.type = "highpass";
      hp.frequency.value = 2600 + i * 90;
      g.gain.setValueAtTime(0.05, tt);
      g.gain.exponentialRampToValueAtTime(0.0005, tt + 0.02);
      s.connect(hp).connect(g).connect(audio.bus);
      s.start(tt, Math.random() * 1.5, 0.03);
    }
  },
  haptic() {
    try {
      navigator.vibrate?.(8);
    } catch {}
    this.tick(0.08);
  },
};

export const makeRnd = (seed = 7) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
