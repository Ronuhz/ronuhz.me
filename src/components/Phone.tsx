import { CSSProperties, ReactNode } from "react";
import type { App } from "@/content";
import { makeRnd } from "@/lib/sfx";
import { AppIcon } from "./AppIcon";

/* Device mockups for the work list. Screens are empty slots for real screenshots: set `shot` on an
   app in content.ts (a file under public/, e.g. "/shots/notlost.png") and it fills the screen.
   Until then the screen shows the app's icon on its colours. */

export function Phone({ children, width = 280, className = "", style }: { children: ReactNode; width?: number; className?: string; style?: CSSProperties }) {
  return (
    <div className={"phone " + className} style={{ "--pw": width + "px", ...style } as CSSProperties} aria-hidden="true">
      <i className="pbtn act" /><i className="pbtn vu" /><i className="pbtn vd" /><i className="pbtn pwr" /><i className="pbtn cam" />
      <div className="pbody" data-sq><div className="pglass" data-sq>
      <div className="screen dk" data-sq>
        {children}
        <div className="di" />
      </div>
      </div></div>
    </div>
  );
}

/* iPad Pro, landscape: thin uniform bezel, camera on the long edge */
export function IPad({ children, width = 460 }: { children: ReactNode; width?: number }) {
  return (
    <div className="ipad" style={{ "--iw": width + "px" } as CSSProperties} aria-hidden="true">
      <div className="ibody" data-sq>
        <i className="icam" />
        <div className="iscreen" data-sq>{children}</div>
      </div>
    </div>
  );
}

/* a Windows console window, for desktop / systems work */
export function Window({ children, title, width = 520 }: { children: ReactNode; title: string; width?: number }) {
  return (
    <div className="term" style={{ "--tw": width + "px" } as CSSProperties} aria-hidden="true">
      <div className="term-win" data-sq>
        <div className="term-bar">
          <span>{title}</span>
          <svg viewBox="0 0 86 10" fill="none" stroke="currentColor"><path d="M0 5h10M38.5.5h9v9h-9zM76 0l10 10M86 0 76 10" /></svg>
        </div>
        <div className="wscreen">{children}</div>
      </div>
    </div>
  );
}

/* console output as text, so it stays sharp at any size */
function Terminal({ lines }: { lines: string[] }) {
  return (
    <div className="tty">
      {lines.map((l, i) => {
        const cmd = l.match(/^([A-Z]:\\[^>]*>)(.*)$/);
        return <div key={i}>{cmd ? <>{cmd[1]}<b>{cmd[2]}</b></> : l}{i === lines.length - 1 && <i />}</div>;
      })}
    </div>
  );
}

/* the screenshot or console output, or a placeholder until there is one */
function Shot({ app }: { app: App }) {
  if (app.terminal) return <Terminal lines={app.terminal} />;
  // a plain <img>: mockup screenshots are small and static; next/image would need sizes per device
  // eslint-disable-next-line @next/next/no-img-element
  if (app.shot) return <img className="shot" src={app.shot} alt={`${app.name}, ${app.platforms} app screenshot`} draggable={false} />;
  return (
    <div className="shot-ph" style={{ "--a": app.colors[0], "--b": app.colors[1] } as CSSProperties}>
      <AppIcon colors={app.colors} icon={app.icon} glyph={app.glyph} size={64} />
      <span>{app.name}</span>
    </div>
  );
}

/* the right device for each app */
export function Device({ app, width }: { app: App; width: number }) {
  if (app.device === "ipad") return <IPad width={width * 1.9}><Shot app={app} /></IPad>;
  if (app.device === "window") return <Window title={app.terminal ? "Command Prompt" : app.name} width={width * 2}><Shot app={app} /></Window>;
  return <Phone width={width}><Shot app={app} /></Phone>;
}

/* a real maze: seeded recursive backtracker, solved with BFS (used by the intro) */
export function buildMaze(cols = 9, rows = 15, seed = 42) {
  const r = makeRnd(seed);
  const wall = { r: new Set<number>(), b: new Set<number>() }; // removed walls (right, bottom)
  const seen = new Set<number>([0]);
  const st = [0];
  while (st.length) {
    const c = st[st.length - 1], x = c % cols, y = (c / cols) | 0;
    const nb = [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]].filter(([a, b]) => a >= 0 && b >= 0 && a < cols && b < rows && !seen.has(b * cols + a));
    if (!nb.length) { st.pop(); continue; }
    const [nx, ny] = nb[(r() * nb.length) | 0], n = ny * cols + nx;
    if (nx > x) wall.r.add(c); else if (nx < x) wall.r.add(n); else if (ny > y) wall.b.add(c); else wall.b.add(n);
    seen.add(n); st.push(n);
  }
  const open = (a: number, b: number) => (b === a + 1 ? wall.r.has(a) : b === a - 1 ? wall.r.has(b) : b === a + cols ? wall.b.has(a) : wall.b.has(b));
  const end = cols * rows - 1, prev = new Map<number, number>([[0, -1]]), q = [0], order: number[] = [];
  while (q.length) {
    const c = q.shift()!; order.push(c);
    if (c === end) break;
    const x = c % cols;
    for (const n of [c + 1, c - 1, c + cols, c - cols]) {
      if (n < 0 || n > end || (n === c + 1 && x === cols - 1) || (n === c - 1 && x === 0) || prev.has(n) || !open(c, n)) continue;
      prev.set(n, c); q.push(n);
    }
  }
  const path: number[] = [];
  for (let c = end; c !== -1; c = prev.get(c)!) path.unshift(c);
  let walls = "";
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const c = y * cols + x;
      if (x < cols - 1 && !wall.r.has(c)) walls += `M${x + 1} ${y}v1`;
      if (y < rows - 1 && !wall.b.has(c)) walls += `M${x} ${y + 1}h1`;
    }
  const pt = (c: number) => `${(c % cols) + 0.5} ${((c / cols) | 0) + 0.5}`;
  return { cols, rows, walls, visited: order, path: "M" + path.map(pt).join("L"), pathLen: path.length, pt };
}
