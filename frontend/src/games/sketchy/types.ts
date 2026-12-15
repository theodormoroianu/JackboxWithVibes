import type { ScoreLine } from "../../components/Scoreboard";
import type { GameViewBase } from "../../protocol";

export type SketchyPhase =
  "intro" | "draw" | "write" | "guess" | "reveal" | "scores" | "gameover";

/** One pen stroke. Points are flattened x, y pairs on a 1000×1000 canvas. */
export interface Stroke {
  /** 0 is black, 1 is the artist's own colour. */
  ink: number;
  /** 0 is thin, 1 is thick. */
  size: number;
  points: number[];
}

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
  /** A title the house made up because too few were written. */
  decoy: boolean;
}

export interface SketchyDisplayView extends GameViewBase {
  gameId: "sketchy";
  phase: SketchyPhase;
  phaseStartedAt: number;
  deadline: number | null;
  roundNumber: number;
  roundCount: number;
  drawingNumber: number;
  drawingCount: number;
  artistId: string | null;
  strokes: Stroke[];
  options: OptionView[];
  /** Titles somebody voted for (fewest votes first), then the real one last. */
  reveal: RevealOption[];
  revealStepMs: number;
  nailed: string[];
  points: Record<string, number | undefined>;
  multiplier: number;
  done: string[];
  waitingOn: string[];
  scores: ScoreLine[];
  winners: string[];
  spicy: boolean;
}

export interface SketchyPlayerView extends GameViewBase {
  gameId: "sketchy";
  phase: SketchyPhase;
  deadline: number | null;
  roundNumber: number;
  roundCount: number;
  prompt: string | null;
  draft: Stroke[];
  submitted: boolean;
  isArtist: boolean;
  wrote: boolean;
  nailed: boolean;
  canGuess: boolean;
  options: OptionView[];
  guessed: string | null;
  score: number;
  delta: number;
  rank: number;
}

export type SketchyAction =
  | { type: "sketch"; strokes: Stroke[]; done?: boolean }
  | { type: "title"; text: string }
  | { type: "guess"; optionId: string };
