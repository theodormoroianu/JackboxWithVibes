/** Keys into backend/data/host.json ("meme" section). */

export function introKey(multiplier: number): string {
  if (multiplier === 1) return "round1";
  if (multiplier === 2) return "round2";
  return "round3";
}

interface ResultLike {
  winners: string[];
  forfeit: boolean;
  sweep: boolean;
}

export function resultKey(game: ResultLike): string {
  if (game.forfeit) return "forfeit";
  if (game.winners.length === 0) return "noVotes";
  if (game.winners.length > 1) return "tie";
  return game.sweep ? "sweep" : "winner";
}
