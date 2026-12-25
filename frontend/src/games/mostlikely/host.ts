/** Keys into backend/data/host.json ("mostlikely" section). */

interface RevealLike {
  reveal: { votes: number }[];
}

/** What the host says once the votes are in: a runaway favourite or a split crowd. */
export function revealKey(game: RevealLike): string {
  const total = game.reveal.reduce((n, c) => n + c.votes, 0);
  if (total === 0) return "noVotes";
  const top = game.reveal.reduce((n, c) => Math.max(n, c.votes), 0);
  return top * 2 > total ? "landslide" : "split";
}
