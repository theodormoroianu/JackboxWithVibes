import type {
  ImpostorDisplayView,
  ImpostorPlayerView,
  PlaceView,
} from "./types";

export const places: PlaceView[] = [
  { name: "Beach", emoji: "🏖️", image: "/art/places/beach.jpg" },
  { name: "Hospital", emoji: "🏥", image: null },
  { name: "Casino", emoji: "🎰", image: null },
];

export function iPlayerView(
  patch: Partial<ImpostorPlayerView> = {},
): ImpostorPlayerView {
  return {
    gameId: "impostor",
    phase: "discuss",
    deadline: null,
    roundNumber: 1,
    roundCount: 5,
    places,
    role: "crew",
    place: "Beach",
    suspects: ["b"],
    votedFor: null,
    canGuess: false,
    canCallVote: true,
    calledVote: false,
    voteCallers: 0,
    impostor: null,
    revealedPlace: null,
    outcome: null,
    score: 0,
    delta: 0,
    rank: 1,
    ...patch,
  };
}

export function iDisplayView(
  patch: Partial<ImpostorDisplayView> = {},
): ImpostorDisplayView {
  return {
    gameId: "impostor",
    phase: "discuss",
    phaseStartedAt: Date.now(),
    deadline: null,
    roundNumber: 1,
    roundCount: 5,
    places,
    firstAsker: "a",
    callers: [],
    callVote: true,
    done: [],
    impostor: null,
    place: null,
    votes: {},
    accused: null,
    guess: null,
    outcome: null,
    points: {},
    scores: [
      { id: "a", score: 0, delta: 0 },
      { id: "b", score: 0, delta: 0 },
    ],
    winners: [],
    ...patch,
  };
}
