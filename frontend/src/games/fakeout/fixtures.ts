import type { PlayerInfo, RoomView } from "../../protocol";
import type { FakeoutDisplayView, FakeoutPlayerView } from "./types";

export const players: PlayerInfo[] = [
  { id: "a", name: "ANA", color: 0, connected: true },
  { id: "b", name: "BO", color: 1, connected: true },
];

export const room: RoomView = {
  code: "KXQ",
  phase: "game",
  players,
  vipId: "a",
  games: [
    {
      id: "fakeout",
      title: "Fakeout",
      tagline: "",
      minPlayers: 2,
      maxPlayers: 12,
      options: [],
    },
  ],
  selectedGameId: "fakeout",
  options: {},
  joinUrl: "http://host/?room=KXQ",
};

export function playerView(
  patch: Partial<FakeoutPlayerView> = {},
): FakeoutPlayerView {
  return {
    gameId: "fakeout",
    phase: "lie",
    deadline: null,
    roundName: "Round One",
    isFinal: false,
    chooserId: "a",
    categories: [],
    category: "Smells",
    question: "Laptops smelled like <BLANK>.",
    lie: null,
    options: [],
    chosenOptionId: null,
    liked: [],
    score: 0,
    delta: 0,
    rank: 1,
    ...patch,
  };
}

export function displayView(
  patch: Partial<FakeoutDisplayView> = {},
): FakeoutDisplayView {
  return {
    gameId: "fakeout",
    phase: "lie",
    phaseStartedAt: Date.now(),
    deadline: null,
    roundName: "Round One",
    roundNumber: 1,
    multiplier: 1,
    isFinal: false,
    questionNumber: 1,
    questionsInRound: 3,
    chooserId: "a",
    categories: [],
    category: "Smells",
    question: "Laptops smelled like <BLANK>.",
    questionSpoken: "Laptops smelled like blank.",
    done: [],
    options: [],
    reveal: [],
    revealStepMs: 7000,
    scores: [
      { id: "a", score: 500, delta: 500, likes: 0 },
      { id: "b", score: 0, delta: 0, likes: 0 },
    ],
    winners: [],
    mostLiked: [],
    truthPoints: 1000,
    liePoints: 500,
    ...patch,
  };
}
