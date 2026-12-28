import { players, room as baseRoom } from "../mostlikely/fixtures";
import type { RoomView } from "../../protocol";
import type { Clue, CountriesDisplayView, CountriesPlayerView } from "./types";

export { players };
export const room: RoomView = { ...baseRoom, selectedGameId: "countries" };

export function clue(patch: Partial<Clue> & Pick<Clue, "kind">): Clue {
  return {
    text: null,
    note: null,
    items: [],
    outline: null,
    map: null,
    flag: null,
    circle: null,
    ...patch,
  };
}

const ROMANIA = {
  path: "M10 10l5 0 0 5z",
  view: [0, 0, 160, 100] as [number, number, number, number],
  spot: [12, 12] as [number, number],
  dot: false,
};

export const REVEAL = {
  answer: {
    name: "Romania",
    capital: "Bucharest",
    region: "Eastern Europe",
    people: "About 19 million people",
    flag: "abc.svg",
    map: ROMANIA,
  },
  points: { a: 1100 },
  misses: { b: ["Hungary", "Moldova"] },
  pins: [],
};

export function cPlayerView(
  patch: Partial<CountriesPlayerView> = {},
): CountriesPlayerView {
  return {
    gameId: "countries",
    phase: "question",
    deadline: null,
    roundNumber: 1,
    roundCount: 5,
    roundKind: "outline",
    roundTitle: "Outlines",
    number: 1,
    count: 3,
    questionId: 7,
    prompt: "Which country has this shape?",
    clues: [],
    input: "text",
    worth: 1000,
    hintsLeft: 4,
    wantsHint: false,
    solved: false,
    out: false,
    points: 0,
    misses: [],
    triesLeft: null,
    answer: null,
    score: 0,
    rank: 1,
    ...patch,
  };
}

export function cDisplayView(
  patch: Partial<CountriesDisplayView> = {},
): CountriesDisplayView {
  return {
    gameId: "countries",
    phase: "question",
    phaseStartedAt: 1,
    deadline: null,
    roundNumber: 1,
    roundCount: 5,
    roundKind: "outline",
    roundTitle: "Outlines",
    number: 1,
    count: 3,
    prompt: "Which country has this shape?",
    clues: [
      clue({ kind: "outline", outline: { d: "M0 0l9 0 0 9z", w: 9, h: 9 } }),
    ],
    worth: 1000,
    hintsLeft: 4,
    solved: [],
    out: [],
    reveal: null,
    scores: players.map((p) => ({ id: p.id, score: 0, delta: 0 })),
    winners: [],
    ...patch,
  };
}
