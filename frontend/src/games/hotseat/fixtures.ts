import type { HotSeatDisplayView, HotSeatPlayerView } from "./types";

export function hPlayerView(
  patch: Partial<HotSeatPlayerView> = {},
): HotSeatPlayerView {
  return {
    gameId: "hotseat",
    phase: "answer",
    deadline: null,
    turnNumber: 1,
    turnCount: 3,
    subjectName: "BO",
    isSubject: false,
    isPicker: false,
    choices: [],
    question: "How often does BO actually shower?",
    answered: false,
    canGuess: false,
    options: [],
    guessed: null,
    mindReader: false,
    score: 0,
    delta: 0,
    rank: 1,
    ...patch,
  };
}

export function hDisplayView(
  patch: Partial<HotSeatDisplayView> = {},
): HotSeatDisplayView {
  return {
    gameId: "hotseat",
    phase: "answer",
    phaseStartedAt: Date.now(),
    deadline: null,
    turnNumber: 1,
    turnCount: 3,
    subjectId: "b",
    pickerId: "c",
    choices: [],
    question: "How often does BO actually shower?",
    options: [],
    reveal: [],
    revealStepMs: 6000,
    mindReaders: [],
    subjectMissing: false,
    points: {},
    done: [],
    waitingOn: ["a", "b", "c"],
    scores: [
      { id: "a", score: 0, delta: 0 },
      { id: "b", score: 0, delta: 0 },
      { id: "c", score: 0, delta: 0 },
    ],
    winners: [],
    spicy: false,
    ...patch,
  };
}
