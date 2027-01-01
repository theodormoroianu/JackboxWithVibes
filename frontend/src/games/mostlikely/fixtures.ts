import type { PlayerInfo, RoomView } from "../../protocol";
import type { MostLikelyDisplayView, MostLikelyPlayerView } from "./types";

export const players: PlayerInfo[] = [
  { id: "a", name: "ANA", color: 0, connected: true },
  { id: "b", name: "BO", color: 1, connected: true },
  { id: "c", name: "CY", color: 2, connected: true },
  { id: "d", name: "DI", color: 3, connected: true },
];

export const room: RoomView = {
  code: "KXQ",
  phase: "game",
  players,
  vipId: "a",
  games: [
    {
      id: "mostlikely",
      title: "Most Likely",
      tagline: "",
      minPlayers: 3,
      maxPlayers: 12,
      options: [],
    },
  ],
  selectedGameId: "mostlikely",
  options: {},
  joinUrl: "http://host/?room=KXQ",
};

export const QUESTION = "Who is most likely to survive a zombie apocalypse?";

export function mPlayerView(
  patch: Partial<MostLikelyPlayerView> = {},
): MostLikelyPlayerView {
  return {
    gameId: "mostlikely",
    phase: "vote",
    deadline: null,
    turnNumber: 1,
    turnCount: 4,
    question: QUESTION,
    candidates: [
      { id: "a", name: "ANA" },
      { id: "b", name: "BO" },
      { id: "c", name: "CY" },
      { id: "d", name: "DI" },
    ],
    votedFor: null,
    canVote: true,
    reveal: [],
    votesReceived: 0,
    score: 0,
    delta: 0,
    rank: 1,
    ...patch,
  };
}

export function mDisplayView(
  patch: Partial<MostLikelyDisplayView> = {},
): MostLikelyDisplayView {
  return {
    gameId: "mostlikely",
    phase: "vote",
    phaseStartedAt: Date.now(),
    deadline: null,
    turnNumber: 1,
    turnCount: 4,
    question: QUESTION,
    done: [],
    waitingOn: ["a", "b", "c", "d"],
    reveal: [],
    revealStepMs: 2500,
    points: {},
    scores: [
      { id: "a", score: 0, delta: 0 },
      { id: "b", score: 0, delta: 0 },
      { id: "c", score: 0, delta: 0 },
      { id: "d", score: 0, delta: 0 },
    ],
    winners: [],
    spicy: false,
    ...patch,
  };
}
