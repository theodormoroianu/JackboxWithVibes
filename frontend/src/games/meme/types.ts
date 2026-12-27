import type { GameViewBase } from "../../protocol";

export type MemePhase =
  "intro" | "write" | "vote" | "result" | "scores" | "gameover";

/** Where a caption goes, in percent of the picture. */
export interface TextBox {
  x: number;
  y: number;
  w: number;
  h: number;
  style: "outline" | "plain";
  align: "top" | "middle" | "bottom";
}

export interface MemeView {
  id: string;
  captions: string[];
}

export interface ResultLine {
  author: string;
  captions: string[] | null;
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
  boxes: TextBox[];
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
  boxes: TextBox[];
  /** The meme this phone is captioning, to send back with the captions. */
  fightId: string | null;
  written: number;
  toWrite: number;
  memes: MemeView[];
  isAuthor: boolean;
  canVote: boolean;
  votedFor: string | null;
  score: number;
  delta: number;
  rank: number;
}

export type MemeAction =
  | { type: "write"; fightId: string; captions: string[] }
  | { type: "vote"; memeId: string };
