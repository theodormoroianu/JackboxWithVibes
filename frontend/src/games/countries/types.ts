import type { ScoreLine } from "../../components/Scoreboard";
import type { GameViewBase } from "../../protocol";

export type CountriesPhase =
  "intro" | "question" | "reveal" | "scores" | "gameover";

export type RoundKind =
  "find" | "outline" | "map" | "neighbours" | "flag" | "capital" | "capital_of";

export interface OutlineView {
  d: string;
  w: number;
  h: number;
}

export interface MapView {
  /** The country's shape, in the coordinates of world.json. */
  path: string;
  /** The part of the map to show: x, y, width, height. */
  view: [number, number, number, number];
  spot: [number, number];
  /** Too small to see without a marker. */
  dot: boolean;
}

export interface CircleView {
  x: number;
  y: number;
  r: number;
}

export type ClueKind =
  | "name"
  | "capital"
  | "outline"
  | "map"
  | "neighbours"
  | "flag"
  | "region"
  | "letters"
  | "circle"
  | "choices";

/** One thing the players get to see; `kind` says which field is filled in. */
export interface Clue {
  kind: ClueKind;
  text: string | null;
  note: string | null;
  items: string[];
  outline: OutlineView | null;
  map: MapView | null;
  flag: string | null;
  circle: CircleView | null;
}

export interface CountriesAnswer {
  name: string;
  capital: string | null;
  region: string;
  people: string;
  flag: string;
  map: MapView;
}

export interface CountriesReveal {
  answer: CountriesAnswer;
  points: Record<string, number>;
  /** Player id -> wrong answers. */
  misses: Record<string, string[]>;
  /** Wrong taps on the map. */
  pins: { playerId: string; x: number; y: number }[];
}

export interface CountriesDisplayView extends GameViewBase {
  gameId: "countries";
  phase: CountriesPhase;
  phaseStartedAt: number;
  deadline: number | null;
  roundNumber: number;
  roundCount: number;
  roundKind: RoundKind;
  roundTitle: string;
  number: number;
  count: number;
  prompt: string | null;
  /** What was given first, then the hints. */
  clues: Clue[];
  worth: number;
  hintsLeft: number;
  solved: string[];
  out: string[];
  reveal: CountriesReveal | null;
  scores: ScoreLine[];
  winners: string[];
}

export interface CountriesPlayerView extends GameViewBase {
  gameId: "countries";
  phase: CountriesPhase;
  deadline: number | null;
  roundNumber: number;
  roundCount: number;
  roundKind: RoundKind;
  roundTitle: string;
  number: number;
  count: number;
  questionId: number;
  prompt: string | null;
  /** Without the pictures: those are on the TV. */
  clues: Clue[];
  input: "text" | "choices" | "map" | null;
  worth: number;
  hintsLeft: number;
  wantsHint: boolean;
  solved: boolean;
  out: boolean;
  points: number;
  misses: { text: string; code: string | null }[];
  triesLeft: number | null;
  answer: string | null;
  score: number;
  rank: number;
}

export type CountriesAction =
  | { type: "guess"; questionId: number; text: string }
  | { type: "choose"; questionId: number; index: number }
  | { type: "tap"; questionId: number; code: string }
  | { type: "hint"; questionId: number };
