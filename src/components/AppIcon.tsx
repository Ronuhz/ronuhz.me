import { CSSProperties } from "react";
import type { Glyph } from "@/content";

const glyphs: Record<Glyph, React.ReactNode> = {
  maze: (
    <g fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 20h60v60H20V40M40 20v40h20M80 40H60v-.01" opacity=".55" />
      <path d="M28 72h22V50h22V28" stroke="#ffe3f5" strokeWidth="8" />
      <circle cx="72" cy="28" r="6" fill="#fff" stroke="none" />
    </g>
  ),
  spark: (
    <g fill="#fff">
      <path d="M50 12c3 20 10 30 30 34-20 4-27 14-30 34-3-20-10-30-30-34 20-4 27-14 30-34Z" />
      <circle cx="78" cy="22" r="5" opacity=".8" />
    </g>
  ),
  tree: (
    <g fill="none" stroke="#ff86cf" strokeWidth="5" strokeLinecap="round">
      <path d="M50 22 30 48M50 22l20 26M30 48 20 72M30 48l12 24" />
      <circle cx="50" cy="20" r="7" fill="#ff86cf" stroke="none" />
      {[[20, 76], [42, 76], [70, 52]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="6" fill="#fff" stroke="none" />)}
    </g>
  ),
};

export function AppIcon({
  colors,
  glyph,
  letter,
  size = 56,
  className = "",
  style,
}: {
  colors: [string, string];
  glyph?: Glyph;
  letter?: string;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={"appicon " + className}
      data-sq
      style={{ width: size, height: size, borderRadius: size * 0.225, background: `linear-gradient(155deg, ${colors[1]}, ${colors[0]} 70%)`, ...style }}
      aria-hidden="true"
    >
      {glyph ? (
        <svg viewBox="0 0 100 100">{glyphs[glyph]}</svg>
      ) : (
        <b style={{ fontSize: size * 0.62 }}>{letter}</b>
      )}
    </span>
  );
}
