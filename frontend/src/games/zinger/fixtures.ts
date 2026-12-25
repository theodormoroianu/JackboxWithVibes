import type { ZingerDisplayView, ZingerPlayerView } from "./types";

export function zPlayerView(
  patch: Partial<ZingerPlayerView> = {},
): ZingerPlayerView {
  return {
    gameId: "zinger",
    phase: "answer",
    deadline: null,
    roundName: "Round One",
    isFinal: false,
    canWrite: false,
    written: false,
    pending: [{ matchupId: "m0", prompt: "A bad name for a gym" }],
    answered: 1,
    toAnswer: 2,
    prompt: null,
    answers: [],
    isAuthor: false,
    canVote: false,
    votedFor: null,
    score: 0,
    delta: 0,
    rank: 1,
    ...patch,
  };
}

export function zDisplayView(
  patch: Partial<ZingerDisplayView> = {},
): ZingerDisplayView {
  return {
    gameId: "zinger",
    phase: "vote",
    phaseStartedAt: Date.now(),
    deadline: null,
    roundName: "Round One",
    multiplier: 1,
    isFinal: false,
    matchupNumber: 1,
    matchupCount: 3,
    prompt: "A bad name for a gym",
    promptSpoken: "A bad name for a gym",
    promptAuthor: null,
    answers: [
      { id: "m0a0", text: "Sweat Lodge" },
      { id: "m0a1", text: "Planet Fitness Lite" },
    ],
    voters: ["c"],
    done: [],
    results: [],
    winners: [],
    sweep: false,
    forfeit: false,
    scores: [
      { id: "a", score: 1100, delta: 1100 },
      { id: "b", score: 0, delta: 0 },
    ],
    gameWinners: [],
    ...patch,
  };
}
