import { CSSProperties } from "react";
import type { Glyph } from "@/content";

const glyphs: Record<Glyph, React.ReactNode> = {
  // a zipper pulled open on a Huffman tree; drawn past the viewBox so it bleeds to the icon's edges
  zip: (
    <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M50 74C46 40 10 14-18-34h136C90 14 54 40 50 74Z" fill="#140a3a" />
      <g fill="none" stroke="#ffe3f5" strokeWidth="12" strokeLinecap="butt" strokeDasharray="6 6">
        <path d="M50 74C46 40 10 14-18-34M50 74C54 40 90 14 118-34M50 84v60" />
      </g>
      <path d="M50 38 28-4M50 38 64 10M64 10 52-16M64 10 82-16" fill="none" stroke="#ff86cf" strokeWidth="5" />
      <g fill="#fff"><circle cx="28" cy="-4" r="7" /><circle cx="52" cy="-16" r="7" /><circle cx="82" cy="-16" r="7" /></g>
      <path d="M35 62h30l-6 24H41Z" fill="#fff" stroke="#fff" strokeWidth="6" />
      <rect x="42" y="80" width="16" height="36" rx="8" fill="#0b0a0a" />
    </g>
  ),
};

export function AppIcon({
  colors,
  icon,
  glyph,
  letter,
  size = 56,
  className = "",
  style,
}: {
  colors: [string, string];
  icon?: string;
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
      {icon ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={icon} alt="" width={size} height={size} draggable={false} />
      ) : glyph ? (
        <svg viewBox="0 0 100 100" overflow="visible">{glyphs[glyph]}</svg>
      ) : (
        <b style={{ fontSize: size * 0.62 }}>{letter}</b>
      )}
    </span>
  );
}
