"use client";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { CONFIG } from "@/content";
import { FitBox } from "./FitBox";
import { Work } from "./Work";
import { Footer } from "./Footer";
import { Tapes } from "./Tapes";
import { useIsland } from "./Island";
import { sfx } from "@/lib/sfx";
import { useSquircles } from "@/lib/squircle";

function MailPill({ label }: { label: string }) {
  const island = useIsland();
  const [done, setDone] = useState(false);
  return (
    <div className="mail" data-sq>
      <a href={`mailto:${CONFIG.email}`}>
        <small>{label} ↗</small>
        <strong>{CONFIG.email}</strong>
      </a>
      <button
        type="button"
        data-sq
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(CONFIG.email);
            island("email copied");
            setDone(true);
            setTimeout(() => setDone(false), 1600);
          } catch {
            island(CONFIG.email);
          }
        }}
      >
        {done ? "copied" : "copy"}
      </button>
    </div>
  );
}



/* the stack as a keyboard deck: press a key (or type its letter) and the readout answers */
function Deck() {
  const island = useIsland();
  const keys = CONFIG.keys;
  const [cur, setCur] = useState(-1);
  const [down, setDown] = useState(-1);
  const [sw, setSw] = useState([true, true, false]);
  const [shake, setShake] = useState(false);
  const deck = useRef<HTMLDivElement>(null);
  const seen = useRef(false);

  const press = (i: number) => {
    setCur(i);
    setDown(i);
    sfx.tick(0.06);
    sfx.haptic();
    setTimeout(() => setDown((d) => (d === i ? -1 : d)), 140);
  };

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => (seen.current = e.isIntersecting));
    if (deck.current) io.observe(deck.current);
    const kd = (e: KeyboardEvent) => {
      if (document.documentElement.classList.contains("lock") || !seen.current || e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      if ((e.target as HTMLElement)?.closest("input, textarea")) return;
      const i = keys.findIndex((k) => k[3] === e.key.toLowerCase());
      if (i >= 0) press(i);
      if (e.key === " " && document.activeElement === document.body) { e.preventDefault(); press(keys.length); }
    };
    addEventListener("keydown", kd);
    return () => { io.disconnect(); removeEventListener("keydown", kd); };
  }, [keys]);

  const toggles: [string, () => void][] = [
    ["open to iOS roles", () => { const on = !sw[0]; setSw([on, sw[1], sw[2]]); island(on ? "open to work · say hi" : "heads down. try again soon"); }],
    ["sweat the details", () => { setShake(true); island("this one can't be turned off"); sfx.haptic(); }],
    ["ship on fridays", () => { const on = !sw[2]; setSw([sw[0], sw[1], on]); island(on ? "bold. respect." : "sensible."); }],
  ];
  const space = cur === keys.length;
  const lit = cur >= 0 && !space ? keys[cur] : null;

  return (
    <div className="deck" ref={deck} data-reveal data-sq>
      <div className="lcd" style={{ "--kc": lit?.[2] } as CSSProperties} data-sq aria-live="polite">
        <span className="lcd-k">{space ? "native." : lit ? lit[0] : "press a key"}</span>
        <span className="lcd-v">{space ? "if the platform can do it, the platform does it" : lit ? lit[1] : "or type s · u · d · a · m · x"}</span>
      </div>
      <div className="toggles">
        {toggles.map(([l, f], i) => (
          <button type="button" key={l} role="switch" aria-checked={sw[i]} className={"tg" + (sw[i] ? " on" : "") + (i === 1 && shake ? " shake" : "")} onAnimationEnd={() => setShake(false)} onClick={f}>
            <i className="led" /><span>{l}</span><b data-sq><s /></b>
          </button>
        ))}
      </div>
      <div className="keys">
        {keys.map(([l, , , k], i) => (
          <button type="button" key={l} style={{ "--kc": keys[i][2] } as CSSProperties} aria-pressed={cur === i} className={"key" + (down === i ? " down" : "") + (cur === i ? " cur" : "")} onPointerDown={() => press(i)} onClick={(e) => e.detail === 0 && press(i)} aria-label={l}>
            <span className="cap" data-sq><small>{k}</small><b>{l}</b></span>
          </button>
        ))}
        <button type="button" className={"key space" + (down === keys.length ? " down" : "") + (space ? " cur" : "")} onPointerDown={() => press(keys.length)} onClick={(e) => e.detail === 0 && press(keys.length)} aria-label="native first, always">
          <span className="cap" data-sq><b>native first, always</b></span>
        </button>
      </div>
    </div>
  );
}

/* rewind arrow around a tiny play triangle; spins back a full turn on hover */
function ReplayIcon() {
  return (
    <svg className="replay-ic" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M4.6 9.2A8 8 0 1 1 4 12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M3.2 4.6 4.4 9.6 9.3 8.2" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10.2 8.9v6.2l5-3.1z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

const SECTIONS = [["work", "apps"], ["about", "about"], ["stack", "stack"], ["contact", "contact"]] as const;

/* which section sits under the middle of the screen ("" while on the hero) */
function useSection() {
  const [cur, setCur] = useState("");
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => setCur((c) => (e.isIntersecting ? e.target.id : c === e.target.id ? "" : c))),
      { rootMargin: "-45% 0px -54% 0px" }
    );
    SECTIONS.forEach(([id]) => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);
  return cur;
}

/* nav links: put the section's visible heading a fixed gap under the nav, whatever the section's padding */
function goTo(e: React.MouseEvent<HTMLDivElement>) {
  const a = (e.target as HTMLElement).closest("a");
  const id = a?.getAttribute("href")?.slice(1);
  const sec = id && document.getElementById(id);
  if (!sec) return;
  e.preventDefault();
  // measured from the section box (headings animate in and the stack one is sticky, so their own
  // rects lie); h2s end at scaleY(1.28) from the bottom, so their ink starts above the layout box
  const pad = parseFloat(getComputedStyle(sec).paddingTop);
  const h2 = sec.querySelector("h2");
  const lift = h2 ? h2.offsetHeight * (1.28 - 1) - parseFloat(getComputedStyle(h2).paddingTop) * 1.28 : 0;
  const nav = document.querySelector(".nav")?.getBoundingClientRect().bottom ?? 64;
  const top = scrollY + sec.getBoundingClientRect().top + pad - lift - nav - 28;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  scrollTo({ top, behavior: reduce ? "auto" : "smooth" });
  history.replaceState(null, "", "#" + id);
}

export function Site({ ready, onReplay }: { ready: boolean; onReplay: () => void }) {
  const main = useRef<HTMLDivElement>(null);
  const section = useSection();
  useSquircles();

  // scroll reveals
  useEffect(() => {
    const els = main.current?.querySelectorAll("[data-reveal]") ?? [];
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && (e.target.setAttribute("data-shown", ""), io.unobserve(e.target))),
      { rootMargin: "0px 0px -12% 0px" }
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);


  return (
    <div ref={main} inert={!ready} className={"site" + (ready ? " ready" : "")}>
      <nav className="nav" data-sq>
        <div className="nav-links" onClick={goTo}>
          {SECTIONS.map(([id, label]) => (
            <a key={id} href={"#" + id} data-sq aria-current={section === id ? "location" : undefined}>{label}</a>
          ))}
        </div>
        <button type="button" className="nav-replay" data-sq onClick={onReplay} aria-label="replay intro" title="replay intro">
          <ReplayIcon />
        </button>
      </nav>

      <header className="band hero" id="top">
        {/* the poster type below is fitted line by line, so the real heading is this one */}
        <h1 className="sr">{CONFIG.fullName}, iOS engineer in Cluj-Napoca, Romania</h1>
        <div className="hero-name wrap" aria-hidden="true">
          <FitBox cls="box rel hname" lines={[CONFIG.name, CONFIG.role]} opts={{ fill: true, cap: true, max: 1.7, hv: 0.6, gap: 0.05 }} />
        </div>
        <div className="hero-foot wrap">
          <p className="hsub">{CONFIG.tagline}</p>
          <MailPill label="email me" />
        </div>
      </header>

      <Tapes words={CONFIG.marquee} />

      <section className="band" id="work">
        <div className="wrap">
          <div className="sec-head">
            <h2 data-reveal>Apps</h2>
          </div>
          <Work />
        </div>
      </section>

      <section className="band about" id="about"
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
          const eye = e.currentTarget.querySelector<HTMLElement>(".eye");
          if (!eye) return;
          const r = eye.getBoundingClientRect();
          eye.dataset.look = e.clientX < r.left ? "left" : e.clientX > r.right ? "right" : "center";
        }}
        onPointerLeave={(e) => e.currentTarget.querySelector(".eye")?.removeAttribute("data-look")}
      >
        <div className="wrap">
          <h2 className="sr">About</h2>
          <div className="hello" data-reveal>
            <p className="goth">hello</p>
            <span className="eye" aria-hidden="true" />
          </div>
          <div className="cols">
            <div>
              {CONFIG.about.map((p, k) => <p key={k} className={k ? "" : "big"} data-reveal>{p}</p>)}
            </div>
            <div className="now" data-reveal>
              {CONFIG.now.map(([h, l]) => (
                <div key={h}>
                  <h3>{h}</h3>
                  <ul>{l.map((x) => <li key={x}>{x}</li>)}</ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section className="band stack" id="stack">
        <div className="wrap stack-cols">
          <div className="stack-l">
            <h2 data-reveal>Stack</h2>
            <p className="stack-p" data-reveal>
              These are the tools I reach for. Press a key to see what I use it for.
            </p>
          </div>
          <Deck />
        </div>
      </section>

      <section className="band contact" id="contact">
        <div className="wrap">
          <h2 className="sr">Contact</h2>
          <div className="sayhi">
            <FitBox lines={["say hi"]} opts={{ fill: true, max: 2.2 }} cls="box" />
          </div>
          <div className="contact-row">
            <p className="contact-q">got an app idea, a bug that won&apos;t die, or a team that needs an iOS person?</p>
            <div className="contact-side">
              <MailPill label="email me" />
              <div className="links">
                {CONFIG.links.map(([t, u]) => (
                  <a key={t} href={u} target="_blank" rel="noopener" data-sq>{t}</a>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer replayIcon={<ReplayIcon />} onReplay={onReplay} />
    </div>
  );
}
