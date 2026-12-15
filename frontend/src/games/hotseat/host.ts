/** Keys into backend/data/host.json ("hotseat" section). */

interface RevealLike {
  subjectMissing: boolean;
  reveal: { real: boolean; guessers: string[] }[];
  mindReaders: string[];
}

/** What the host says once the real answer is shown. */
export function verdictKey(game: RevealLike): string {
  if (game.subjectMissing) return "noAnswer";
  const guessers = game.reveal.flatMap((o) => o.guessers).length;
  const right = game.reveal.find((o) => o.real)?.guessers.length ?? 0;
  if (guessers === 0)
    return game.mindReaders.length ? "mindReader" : "nobodyKnew";
  if (right === 0) return "nobodyKnew";
  return right === guessers ? "everyoneKnew" : "someKnew";
}
