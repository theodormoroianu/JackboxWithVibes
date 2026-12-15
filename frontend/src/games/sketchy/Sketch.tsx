import { CANVAS, SIZES, inkColor, strokePath } from "./strokes";
import type { Stroke } from "./types";

/** A drawing on a paper-white square. */
export function Sketch({
  strokes,
  color,
  className = "",
  label = "A drawing",
}: {
  strokes: Stroke[];
  /** The artist's player colour (for ink 1). */
  color: number;
  className?: string;
  label?: string;
}) {
  return (
    <svg
      className={`sketch ${className}`}
      viewBox={`0 0 ${String(CANVAS)} ${String(CANVAS)}`}
      role="img"
      aria-label={label}
    >
      <rect width={CANVAS} height={CANVAS} fill="#fffdf6" />
      {strokes.map((s, i) => (
        <path
          key={i}
          d={strokePath(s.points)}
          fill="none"
          stroke={inkColor(s.ink, color)}
          strokeWidth={SIZES[s.size] ?? SIZES[0]}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
    </svg>
  );
}
