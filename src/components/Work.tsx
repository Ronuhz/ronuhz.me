"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { CONFIG } from "@/content";
import { AppIcon } from "./AppIcon";
import { Maze } from "./Maze";
import type { App } from "@/content";
import { buildMaze, Device, IPad } from "./Phone";
import { sfx } from "@/lib/sfx";

function MazePreview({ app }: { app: App }) {
  const [seed, setSeed] = useState(0);
  const maze = useMemo(() => seed ? buildMaze(17, 12, seed * 179) : null, [seed]);
  return (
    <>
      {maze ? (
        <IPad width={456}>
          <Maze key={seed} m={maze} done={1.2} draw={0.65} />
        </IPad>
      ) : <Device app={app} width={240} />}
      <div className="maze-controls">
        <button type="button" onClick={() => { sfx.haptic(); setSeed(seed + 1); }}>
          {maze ? "new maze" : "solve a maze"}
        </button>
        {maze && <button type="button" onClick={() => setSeed(0)}>app preview</button>}
        <span className="sr" role="status">{maze && `Shortest route found in ${maze.pathLen - 1} moves after visiting ${maze.visited.length} cells.`}</span>
      </div>
    </>
  );
}

export function Work() {
  const apps = CONFIG.apps;
  const [hover, setHover] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const floater = useRef<HTMLDivElement>(null);
  const fine = useRef(false);
  const target = useRef({ x: 0, y: 0 });
  const hovering = useRef(false);

  // a phone that follows the cursor with a little spring + tilt; the loop only runs while hovering
  const loopOn = useRef<(() => void) | null>(null);
  useEffect(() => {
    fine.current = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches;
    if (!fine.current) return;
    let x = 0, y = 0, vx = 0, raf = 0, on = false, idle = 0;
    const loop = () => {
      const t = target.current;
      const nx = x + (t.x - x) * 0.16;
      vx = nx - x;
      x = nx;
      y += (t.y - y) * 0.16;
      if (floater.current) {
        const preview = floater.current.querySelector<HTMLElement>(".fl-s.on");
        const w = preview?.offsetWidth ?? 0, h = preview?.offsetHeight ?? 0;
        const left = x + w + 48 < innerWidth ? x + 36 : x - w - 36;
        const top = Math.max(12, Math.min(y - h / 2, innerHeight - h - 12));
        floater.current.style.transform = `translate3d(${left}px, ${top}px, 0) rotate(${Math.max(-10, Math.min(10, vx * 0.6))}deg)`;
      }
      idle = hovering.current ? 0 : idle + 1;
      if (idle > 30) {
        on = false;
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    loopOn.current = () => {
      if (on) return;
      if (!x && !y) ({ x, y } = target.current);
      on = true;
      raf = requestAnimationFrame(loop);
    };
    const mv = (e: PointerEvent) => (target.current = { x: e.clientX, y: e.clientY });
    addEventListener("pointermove", mv, { passive: true });
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("pointermove", mv);
    };
  }, []);

  const active = apps.find((a) => a.id === hover && a.id !== open);

  return (
    <>
      <ul
        className="work"
        onPointerLeave={() => {
          hovering.current = false;
          setHover(null);
        }}
      >
        {apps.map((a, idx) => {
          const isOpen = open === a.id;
          return (
            <li key={a.id} className={isOpen ? "open" : ""} data-reveal style={{ transitionDelay: idx * 60 + "ms" }}>
              <h3 className="rowh">
                <button
                  type="button"
                  className="row"
                  aria-expanded={isOpen}
                  onPointerEnter={() => {
                    if (!fine.current || isOpen) return;
                    if (hover !== a.id) sfx.tick(0.035);
                    hovering.current = true;
                    loopOn.current?.();
                    setHover(a.id);
                  }}
                  onPointerLeave={() => { hovering.current = false; setHover(null); }}
                  onClick={() => {
                    hovering.current = false;
                    setHover(null);
                    sfx.haptic();
                    setOpen(isOpen ? null : a.id);
                  }}
                >
                  <span className="wn">{String(idx + 1).padStart(2, "0")}</span>
                  <AppIcon colors={a.colors} icon={a.icon} glyph={a.glyph} size={64} className="wi" />
                  <span className="wtb">
                    <span className="wt">{a.name}</span>
                    {a.badge && <em className="wbadge" data-sq>{a.badge}</em>}
                  </span>
                  <span className="wd">{a.blurb}</span>
                  <span className="wm">
                    <span className="wm-y">{a.year}</span>
                    <span className="wm-p">{a.platforms}</span>
                  </span>
                  <span className="plus" aria-hidden="true">+</span>
                </button>
              </h3>
              <div className="detail" inert={!isOpen}>
                <div className="detail-in">
                  <div className="d-phone">
                    {a.id === "notlost" && isOpen ? <MazePreview app={a} /> : <Device app={a} width={240} />}
                  </div>
                  <div className="d-text">
                    <p className="d-role">{a.role}</p>
                    <p className="d-long">{a.long}</p>
                    <ul className="chips">
                      {a.tech.map((t) => <li key={t}>{t}</li>)}
                    </ul>
                    <div className="d-links">
                      {a.links.map(([t, u]) => (
                        <a key={t} href={u} target={u.startsWith("http") ? "_blank" : undefined} rel="noopener" data-sq>
                          {t} <span aria-hidden="true">↗</span>
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <div ref={floater} className={"floater" + (active ? " on" : "")} aria-hidden="true">
        {apps.map((a) => (
          <div key={a.id} className={"fl-s" + (active?.id === a.id ? " on" : "")}>
            <Device app={a} width={230} />
          </div>
        ))}
      </div>
    </>
  );
}
