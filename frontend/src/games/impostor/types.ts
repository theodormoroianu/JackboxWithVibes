import type { ScoreLine } from "../../components/Scoreboard";
import type { GameViewBase } from "../../protocol";

export type ImpostorPhase =
  | "intro"
  | "discuss"
  | "vote"
  | "lastChance"
  | "result"
  | "scores"
  | "gameover";

export type Outcome = "caught" | "stole" | "escaped" | "guessed" | "wrongGuess";

export interface PlaceView {
  name: string;
  emoji: string;
  /** Photo URL, when scripts/get_places.py has downloaded one. */
  image: string | null;
}

export interface ImpostorDisplayView extends GameViewBase {
  gameId: "impostor";
  phase: ImpostorPhase;
  phaseStartedAt: number;
  deadline: number | null;
  roundNumber: number;
  roundCount: number;
  places: PlaceView[];
  firstAsker: string;
  callers: string[];
  callVote: boolean;
  done: string[];
  impostor: string | null;
  place: string | null;
  votes: Record<string, string | undefined>;
  accused: string | null;
  guess: string | null;
  outcome: Outcome | null;
  points: Record<string, number | undefined>;
  scores: ScoreLine[];
  winners: string[];
}

export interface ImpostorPlayerView extends GameViewBase {
  gameId: "impostor";
  phase: ImpostorPhase;
  deadline: number | null;
  roundNumber: number;
  roundCount: number;
  places: PlaceView[];
  role: "crew" | "impostor";
  place: string | null;
  suspects: string[];
  votedFor: string | null;
  canGuess: boolean;
  canCallVote: boolean;
  calledVote: boolean;
  voteCallers: number;
  impostor: string | null;
  revealedPlace: string | null;
  outcome: Outcome | null;
  score: number;
  delta: number;
  rank: number;
}

export type ImpostorAction =
  | { type: "callVote" }
  | { type: "cancelVote" }
  | { type: "vote"; suspectId: string }
  | { type: "guess"; place: string };

export const IMPOSTOR_WINS: readonly Outcome[] = [
  "stole",
  "escaped",
  "guessed",
];

export const OUTCOME_TITLES: Record<Outcome, string> = {
  caught: "Impostor caught!",
  stole: "Caught… but they stole it!",
  escaped: "The impostor escaped!",
  guessed: "The impostor figured it out!",
  wrongGuess: "Wrong guess! Crew wins!",
};
