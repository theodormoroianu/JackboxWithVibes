import type { GameViewBase } from "../../protocol";

export type FakeoutPhase =
  | "intro"
  | "category"
  | "lie"
  | "choose"
  | "reveal"
  | "scores"
  | "gameover";

export interface OptionView {
  id: string;
  text: string;
}

export interface RevealStep {
  optionId: string;
  text: string;
  isTruth: boolean;
  house: boolean;
  pickers: string[];
  authors: string[];
  points: number;
  likes: number;
}

export interface ScoreLine {
  id: string;
  score: number;
  delta: number;
  likes: number;
}

export interface FakeoutDisplayView extends GameViewBase {
  gameId: "fakeout";
  phase: FakeoutPhase;
  phaseStartedAt: number;
  deadline: number | null;
  roundName: string;
  roundNumber: number;
  multiplier: number;
  isFinal: boolean;
  questionNumber: number;
  questionsInRound: number;
  chooserId: string | null;
  categories: string[];
  category: string | null;
  question: string | null;
  questionSpoken: string | null;
  done: string[];
  options: OptionView[];
  reveal: RevealStep[];
  revealStepMs: number;
  scores: ScoreLine[];
  winners: string[];
  mostLiked: string[];
  truthPoints: number;
  liePoints: number;
}

export interface FakeoutPlayerView extends GameViewBase {
  gameId: "fakeout";
  phase: FakeoutPhase;
  deadline: number | null;
  roundName: string;
  isFinal: boolean;
  chooserId: string | null;
  categories: string[];
  category: string | null;
  question: string | null;
  lie: string | null;
  suggestions: string[];
  options: OptionView[];
  chosenOptionId: string | null;
  liked: string[];
  score: number;
  delta: number;
  rank: number;
}

export type FakeoutAction =
  | { type: "pickCategory"; index: number }
  | { type: "lie"; text: string }
  | { type: "lieForMe" }
  | { type: "choose"; optionId: string }
  | { type: "like"; optionId: string }
  | { type: "skip" };
