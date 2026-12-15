import { playerColor } from "../../components/colors";

export const CANVAS = 1000;
export const SIZES = [12, 30] as const;
export const BLACK = "#1b1b2f";

export function inkColor(ink: number, artistColor: number): string {
  return ink === 1 ? playerColor(artistColor) : BLACK;
}

/** SVG path data for a stroke; a single point becomes a dot. */
export function strokePath(points: number[]): string {
  const [x0 = 0, y0 = 0] = points;
  if (points.length <= 2) return `M${String(x0)} ${String(y0)}l0 0.1`;
  let d = `M${String(x0)} ${String(y0)}`;
  for (let i = 2; i + 1 < points.length; i += 2)
    d += `L${String(points[i])} ${String(points[i + 1])}`;
  return d;
}
