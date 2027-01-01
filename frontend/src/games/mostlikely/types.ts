import type { ScoreLine } from "../../components/Scoreboard";
import type { GameViewBase } from "../../protocol";

export type MostLikelyPhase =
  "intro" | "vote" | "reveal" | "scores" | "gameover";

/** Points per OTHER player who voted for the same person (see backend VOTE_POINTS). */
export const VOTE_POINTS = 100;

export interface CandidateView {
  id: string;
  name: string;
}

export interface VoteCount {
  /** The player who received the votes. */
  id: string;
  votes: number;
  voters: string[];
}

export interface MostLikelyDisplayView extends GameViewBase {
  gameId: "mostlikely";
  phase: MostLikelyPhase;
  phaseStartedAt: number;
  deadline: number | null;
  turnNumber: number;
  turnCount: number;
  question: string | null;
  done: string[];
  waitingOn: string[];
  /** Players who got votes, most first; empty until voting closes. */
  reveal: VoteCount[];
  revealStepMs: number;
  /** Voter -> points earned this turn; empty until voting closes. */
  points: Record<string, number>;
  scores: ScoreLine[];
  winners: string[];
  spicy: boolean;
}

export interface MostLikelyPlayerView extends GameViewBase {
  gameId: "mostlikely";
  phase: MostLikelyPhase;
  deadline: number | null;
  turnNumber: number;
  turnCount: number;
  question: string | null;
  candidates: CandidateView[];
  votedFor: string | null;
  canVote: boolean;
  reveal: VoteCount[];
  votesReceived: number;
  score: number;
  delta: number;
  rank: number;
}
