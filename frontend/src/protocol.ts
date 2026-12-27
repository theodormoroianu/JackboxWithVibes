/** Wire types shared with the FastAPI backend (app/room.py, app/rooms.py). */

export interface PlayerInfo {
  id: string;
  name: string;
  color: number;
  connected: boolean;
}

/** A toggle is a boolean, a choice one value, a multi-select a list of values. */
export type OptionValue = boolean | string | string[];

export interface OptionChoice {
  value: string;
  label: string;
}

export interface GameOption {
  id: string;
  label: string;
  description: string;
  kind: "toggle" | "choice" | "multi";
  choices: OptionChoice[];
  default: OptionValue;
}

export interface GameInfo {
  id: string;
  title: string;
  tagline: string;
  minPlayers: number;
  maxPlayers: number;
  options: GameOption[];
}

export interface RoomView {
  /** Three letters, shown on the TV. */
  code: string;
  phase: "lobby" | "game";
  players: PlayerInfo[];
  vipId: string | null;
  games: GameInfo[];
  selectedGameId: string;
  /** Current option values, per game id. */
  options: Record<string, Record<string, OptionValue | undefined> | undefined>;
  joinUrl: string;
}

/** Game views are game-specific; each game module narrows them. */
export interface GameViewBase {
  gameId: string;
  phase: string;
}

export interface StateMessage {
  type: "state";
  serverTime: number;
  you: string | null;
  room: RoomView;
  game: GameViewBase | null;
  /** English -> second language, for content in `game`; empty when only English is on. */
  translations: Record<string, string>;
}

/** A new device tried to join mid-game: is it one of the players whose phone dropped out? */
export interface RejoinMessage {
  type: "rejoin";
  /** The dropped player with the name that was typed, if any. */
  match: string | null;
  players: { id: string; name: string; color: number }[];
}

/** Which room this phone is in or, without a name yet, will join. */
export interface RoomMessage {
  type: "room";
  code: string;
}

/** The room wasn't found, or there isn't exactly one to choose. */
export interface NoRoomMessage {
  type: "noRoom";
  /** The code that was asked for, if any. */
  code: string | null;
  anyOpen: boolean;
}

export type ServerMessage =
  | StateMessage
  | RejoinMessage
  | RoomMessage
  | NoRoomMessage
  | { type: "error"; message: string }
  | { type: "kicked" };

export type ClientMessage =
  | { type: "hello"; role: "display"; room: string | null }
  | { type: "findRoom"; room: string | null }
  | {
      type: "hello";
      role: "player";
      room: string | null;
      name: string;
      playerId: string | null;
    }
  | { type: "hello"; role: "player"; room: string | null; claim: string }
  | { type: "selectGame"; gameId: string }
  | {
      type: "setOption";
      gameId: string;
      optionId: string;
      value: OptionValue;
    }
  | { type: "startGame" }
  | { type: "backToLobby" }
  | { type: "kick"; playerId: string }
  | { type: "rename"; name: string }
  | { type: "game"; action: { type: string } & Record<string, unknown> };

export type Send = (message: ClientMessage) => void;

export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null || !("type" in data))
      return null;
    const { type } = data;
    if (
      type === "state" ||
      type === "error" ||
      type === "kicked" ||
      type === "rejoin" ||
      type === "room" ||
      type === "noRoom"
    ) {
      return data as ServerMessage;
    }
    return null;
  } catch {
    return null;
  }
}
