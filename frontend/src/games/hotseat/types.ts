import type { ScoreLine } from "../../components/Scoreboard";
import type { GameViewBase } from "../../protocol";

export type HotSeatPhase =
  "intro" | "pick" | "answer" | "guess" | "reveal" | "scores" | "gameover";

export interface OptionView {
  id: string;
  text: string;
}

export interface RevealOption {
  id: string;
  text: string;
  authors: string[];
  guessers: string[];
  real: boolean;
}

export interface HotSeatDisplayView extends GameViewBase {
  gameId: "hotseat";
  phase: HotSeatPhase;
  phaseStartedAt: number;
  deadline: number | null;
  turnNumber: number;
  turnCount: number;
  subjectId: string;
  pickerId: string;
  choices: string[];
  question: string | null;
  options: OptionView[];
  /** Fake answers somebody fell for (fewest votes first), then the real one last. */
  reveal: RevealOption[];
  revealStepMs: number;
  mindReaders: string[];
  subjectMissing: boolean;
  points: Record<string, number | undefined>;
  done: string[];
  waitingOn: string[];
  scores: ScoreLine[];
  winners: string[];
  spicy: boolean;
}

export interface HotSeatPlayerView extends GameViewBase {
  gameId: "hotseat";
  phase: HotSeatPhase;
  deadline: number | null;
  turnNumber: number;
  turnCount: number;
  subjectName: string;
  isSubject: boolean;
  isPicker: boolean;
  choices: string[];
  question: string | null;
  answered: boolean;
  canGuess: boolean;
  options: OptionView[];
  guessed: string | null;
  mindReader: boolean;
  score: number;
  delta: number;
  rank: number;
}

export type HotSeatAction =
  | { type: "pick"; index: number }
  | { type: "answer"; text: string }
  | { type: "guess"; optionId: string };
