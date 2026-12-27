import type { MemeDisplayView, MemePlayerView, TextBox } from "./types";

export const CLASSIC: TextBox[] = [
  { x: 2, y: 1, w: 96, h: 32, style: "outline", align: "top" },
  { x: 2, y: 67, w: 96, h: 32, style: "outline", align: "bottom" },
];

export function mPlayerView(
  patch: Partial<MemePlayerView> = {},
): MemePlayerView {
  return {
    gameId: "meme",
    phase: "write",
    deadline: null,
    roundName: "Round One",
    topic: "Monday mornings",
    templateName: "Drake Hotline Bling",
    templateImage: "/art/memes/drake.jpg",
    boxes: CLASSIC,
    fightId: "r0f0",
    written: 0,
    toWrite: 2,
    memes: [],
    isAuthor: false,
    canVote: false,
    votedFor: null,
    score: 0,
    delta: 0,
    rank: 1,
    ...patch,
  };
}

export function mDisplayView(
  patch: Partial<MemeDisplayView> = {},
): MemeDisplayView {
  return {
    gameId: "meme",
    phase: "vote",
    phaseStartedAt: Date.now(),
    deadline: null,
    roundName: "Round One",
    multiplier: 1,
    fightNumber: 1,
    fightCount: 2,
    topic: "Monday mornings",
    templateName: "Drake Hotline Bling",
    templateImage: "/art/memes/drake.jpg",
    boxes: CLASSIC,
    memes: [
      { id: "f0m0", captions: ["Me explaining my code", "To a rubber duck"] },
      { id: "f0m1", captions: ["My code", "After one comment"] },
    ],
    voters: ["a", "b", "c", "d"],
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
