import type { buildMaze } from "./Phone";

type Props = {
  m: ReturnType<typeof buildMaze>;
  done: number;
  draw: number;
};

export function Maze({ m, done, draw }: Props) {
  const per = (done * 1000) / Math.max(1, m.visited.length);
  return (
    <svg viewBox={`-0.3 -0.3 ${m.cols + 0.6} ${m.rows + 0.6}`}>
      {m.visited.map((c, i) => (
        <rect key={c} x={(c % m.cols) + 0.1} y={((c / m.cols) | 0) + 0.1} width=".8" height=".8" rx=".2" className="bm-v" style={{ animationDelay: `${i * per}ms` }} />
      ))}
      <path d={m.walls} className="bm-w" />
      <rect x="0" y="0" width={m.cols} height={m.rows} className="bm-f" />
      <path d={m.path} className="bm-p" pathLength="1" style={{ animationDelay: `${done}s`, animationDuration: `${draw}s` }} />
      <circle cx=".5" cy=".5" r=".3" className="bm-s" />
      <circle cx={m.cols - 0.5} cy={m.rows - 0.5} r=".3" className="bm-e" />
    </svg>
  );
}
