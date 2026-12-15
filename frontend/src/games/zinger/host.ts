/** Keys into backend/data/host.json ("zinger" section). */
export { introKey } from "../fakeout/host";

interface ResultLike {
  winners: string[];
  forfeit: boolean;
  sweep: boolean;
  isFinal: boolean;
}

export function resultKey(game: ResultLike): string {
  if (game.forfeit) return "forfeit";
  if (game.winners.length === 0) return "noVotes";
  if (game.winners.length > 1 && !game.isFinal) return "tie";
  return game.sweep ? "sweep" : "winner";
}
