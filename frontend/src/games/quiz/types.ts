import type { GameViewBase } from "../../protocol";

export type QuizPhase = "intro" | "question" | "reveal" | "scores" | "gameover";

export interface QuizOption {
  id: string;
  text: string;
}

export interface QuizScoreLine {
  id: string;
  score: number;
  delta: number;
}

export interface QuizReveal {
  rightId: string;
  /** Player id -> option id. */
  picks: Record<string, string>;
  points: Record<string, number>;
  tooSlow: string[];
}

export interface QuizDisplayView extends GameViewBase {
  gameId: "quiz";
  phase: QuizPhase;
  phaseStartedAt: number;
  deadline: number | null;
  topics: string[];
  difficulty: number;
  number: number;
  count: number;
  topic: string | null;
  level: number | null;
  question: string | null;
  options: QuizOption[];
  answered: string[];
  reveal: QuizReveal | null;
  scores: QuizScoreLine[];
  winners: string[];
}

export interface QuizPlayerView extends GameViewBase {
  gameId: "quiz";
  phase: QuizPhase;
  deadline: number | null;
  number: number;
  count: number;
  question: string | null;
  options: QuizOption[];
  picked: string | null;
  tooSlow: boolean;
  right: boolean | null;
  points: number;
  score: number;
  rank: number;
}

// A type alias, not an interface: actions must fit Record<string, unknown>.
// eslint-disable-next-line @typescript-eslint/consistent-type-definitions
export type QuizAction = { type: "answer"; optionId: string };
