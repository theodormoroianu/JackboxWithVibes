import type { GameViewBase } from "../../protocol";

export type ZingerPhase =
  "intro" | "prompt" | "answer" | "vote" | "result" | "scores" | "gameover";

export interface AnswerView {
  id: string;
  text: string;
}

export interface ResultLine {
  author: string;
  text: string | null;
  voters: string[];
  points: number;
}

export interface ScoreLine {
  id: string;
  score: number;
  delta: number;
}

export interface ZingerDisplayView extends GameViewBase {
  gameId: "zinger";
  phase: ZingerPhase;
  phaseStartedAt: number;
  deadline: number | null;
  roundName: string;
  multiplier: number;
  isFinal: boolean;
  matchupNumber: number;
  matchupCount: number;
  prompt: string | null;
  promptSpoken: string | null;
  promptAuthor: string | null;
  answers: AnswerView[];
  voters: string[];
  done: string[];
  results: ResultLine[];
  winners: string[];
  sweep: boolean;
  forfeit: boolean;
  scores: ScoreLine[];
  gameWinners: string[];
}

export interface PendingPrompt {
  matchupId: string;
  prompt: string;
}

export interface ZingerPlayerView extends GameViewBase {
  gameId: "zinger";
  phase: ZingerPhase;
  deadline: number | null;
  roundName: string;
  isFinal: boolean;
  canWrite: boolean;
  written: boolean;
  pending: PendingPrompt[];
  answered: number;
  toAnswer: number;
  prompt: string | null;
  answers: AnswerView[];
  isAuthor: boolean;
  canVote: boolean;
  votedFor: string | null;
  score: number;
  delta: number;
  rank: number;
}

export type ZingerAction =
  | { type: "answer"; matchupId: string; text: string }
  | { type: "answer"; matchupId: string; texts: string[] }
  | { type: "prompt"; text: string }
  | { type: "vote"; answerId: string };
