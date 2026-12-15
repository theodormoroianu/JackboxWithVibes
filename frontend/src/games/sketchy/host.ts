import type { SketchyDisplayView } from "./types";

/** What the host says once the real title is shown (backend/data/host.json). */
export function verdictKey(game: Pick<SketchyDisplayView, "reveal">): string {
  const guessers = game.reveal.flatMap((o) => o.guessers).length;
  const right = game.reveal.find((o) => o.real)?.guessers.length ?? 0;
  if (right === 0) return "nobodyKnew";
  return right === guessers ? "everyoneKnew" : "someKnew";
}
