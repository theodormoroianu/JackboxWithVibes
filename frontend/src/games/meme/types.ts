import type { GameViewBase } from "../../protocol";

export type MemePhase =
  "intro" | "write" | "vote" | "result" | "scores" | "gameover";

export interface MemeView {
  id: string;
  top: string;
  bottom: string;
}

export interface ResultLine {
  author: string;
  top: string | null;
  bottom: string | null;
  voters: string[];
  points: number;
}

export interface ScoreLine {
  id: string;
  score: number;
  delta: number;
}

export interface MemeDisplayView extends GameViewBase {
  gameId: "meme";
  phase: MemePhase;
  phaseStartedAt: number;
  deadline: number | null;
  roundName: string;
  multiplier: number;
  fightNumber: number;
  fightCount: number;
  topic: string | null;
  templateName: string | null;
  templateImage: string | null;
  memes: MemeView[];
  voters: string[];
  done: string[];
  results: ResultLine[];
  winners: string[];
  sweep: boolean;
  forfeit: boolean;
  scores: ScoreLine[];
  gameWinners: string[];
}

export interface MemePlayerView extends GameViewBase {
  gameId: "meme";
  phase: MemePhase;
  deadline: number | null;
  roundName: string;
  topic: string | null;
  templateName: string | null;
  templateImage: string | null;
  submitted: boolean;
  memes: MemeView[];
  isAuthor: boolean;
  canVote: boolean;
  votedFor: string | null;
  score: number;
  delta: number;
  rank: number;
}

export type MemeAction =
  | { type: "write"; top: string; bottom: string }
  | { type: "vote"; memeId: string };
