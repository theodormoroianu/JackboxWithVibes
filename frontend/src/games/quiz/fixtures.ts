import type { GameInfo, RoomView } from "../../protocol";
import { room } from "../fakeout/fixtures";
import type { QuizDisplayView, QuizPlayerView } from "./types";

const OPTIONS = [
  { id: "0", text: "Rhine" },
  { id: "1", text: "Danube" },
  { id: "2", text: "Elbe" },
  { id: "3", text: "Vistula" },
];

export const quizInfo: GameInfo = {
  id: "quiz",
  title: "Know-It-All",
  tagline: "Quick-fire trivia.",
  minPlayers: 2,
  maxPlayers: 12,
  options: [
    {
      id: "topics",
      label: "Topics",
      description: "",
      kind: "multi",
      choices: [
        { value: "geo", label: "Geography" },
        { value: "sci", label: "Science" },
        { value: "art", label: "Art" },
      ],
      default: ["geo", "sci", "art"],
    },
    {
      id: "difficulty",
      label: "Difficulty",
      description: "",
      kind: "choice",
      choices: Array.from({ length: 10 }, (_, i) => ({
        value: String(i + 1),
        label: String(i + 1),
      })),
      default: "4",
    },
    {
      id: "spicy",
      label: "18+",
      description: "",
      kind: "toggle",
      choices: [],
      default: false,
    },
  ],
};

export function quizRoom(options: RoomView["options"] = {}): RoomView {
  return {
    ...room,
    phase: "lobby",
    games: [...room.games, quizInfo],
    selectedGameId: "quiz",
    options,
  };
}

export function qPlayerView(
  patch: Partial<QuizPlayerView> = {},
): QuizPlayerView {
  return {
    gameId: "quiz",
    phase: "question",
    deadline: null,
    number: 3,
    count: 10,
    question: "Which river flows through Vienna?",
    options: OPTIONS,
    picked: null,
    skipped: false,
    tooSlow: false,
    right: null,
    points: 0,
    score: 1000,
    rank: 2,
    ...patch,
  };
}

export function qDisplayView(
  patch: Partial<QuizDisplayView> = {},
): QuizDisplayView {
  return {
    gameId: "quiz",
    phase: "question",
    phaseStartedAt: Date.now(),
    deadline: null,
    topics: ["Geography", "Science"],
    difficulty: 4,
    number: 3,
    count: 10,
    topic: "Geography",
    level: 2,
    question: "Which river flows through Vienna?",
    options: OPTIONS,
    answered: [],
    reveal: null,
    scores: [],
    winners: [],
    ...patch,
  };
}
