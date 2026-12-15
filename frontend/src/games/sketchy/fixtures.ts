import type { SketchyDisplayView, SketchyPlayerView, Stroke } from "./types";

export const LINE: Stroke = { ink: 0, size: 0, points: [100, 100, 900, 900] };

export function sPlayerView(
  patch: Partial<SketchyPlayerView> = {},
): SketchyPlayerView {
  return {
    gameId: "sketchy",
    phase: "draw",
    deadline: null,
    roundNumber: 1,
    roundCount: 1,
    prompt: "A cat filing its taxes",
    draft: [],
    submitted: false,
    isArtist: false,
    wrote: false,
    nailed: false,
    canGuess: false,
    options: [],
    guessed: null,
    score: 0,
    delta: 0,
    rank: 1,
    ...patch,
  };
}

export function sDisplayView(
  patch: Partial<SketchyDisplayView> = {},
): SketchyDisplayView {
  return {
    gameId: "sketchy",
    phase: "write",
    phaseStartedAt: Date.now(),
    deadline: null,
    roundNumber: 1,
    roundCount: 1,
    drawingNumber: 1,
    drawingCount: 3,
    artistId: "b",
    strokes: [LINE],
    options: [],
    reveal: [],
    revealStepMs: 6000,
    nailed: [],
    points: {},
    multiplier: 1,
    done: [],
    waitingOn: ["a", "c"],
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
