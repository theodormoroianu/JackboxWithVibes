import type { QuizReveal } from "./types";

export const LETTERS = ["A", "B", "C", "D", "E", "F"];

/** Which host line goes with a reveal. */
export function revealKey(reveal: QuizReveal): string {
  const picks = Object.values(reveal.picks);
  const right = picks.filter((p) => p === reveal.rightId).length;
  if (picks.length > 0 && right === picks.length) return "everyoneRight";
  if (right === 0) return "nobodyRight";
  return "someRight";
}

export function signed(points: number): string {
  return points > 0 ? `+${String(points)}` : `−${String(Math.abs(points))}`;
}
