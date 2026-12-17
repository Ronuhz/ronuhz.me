"use client";
import { useEffect, useRef, useState } from "react";
import { CONFIG } from "@/content";
import { AppIcon } from "./AppIcon";
import { Device } from "./Phone";
import { sfx } from "@/lib/sfx";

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
    fine.current = matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!fine.current) return;
    let x = 0, y = 0, vx = 0, raf = 0, on = false, idle = 0;
    const loop = () => {
      const t = target.current;
      const nx = x + (t.x - x) * 0.16;
      vx = nx - x;
      x = nx;
      y += (t.y - y) * 0.16;
      if (floater.current) floater.current.style.transform = `translate3d(${x + 36}px, ${y - 180}px, 0) rotate(${Math.max(-14, Math.min(14, vx * 0.6))}deg)`;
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
                    if (fine.current && hover !== a.id) sfx.tick(0.035);
                    hovering.current = true;
                    loopOn.current?.();
                    setHover(a.id);
                  }}
                  onClick={() => {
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
                    <Device app={a} width={240} />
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
