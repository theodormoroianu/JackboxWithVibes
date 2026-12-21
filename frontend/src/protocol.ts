/** Wire types shared with the FastAPI backend (app/room.py). */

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
}

/** A new device tried to join mid-game: is it one of the players whose phone dropped out? */
export interface RejoinMessage {
  type: "rejoin";
  /** The dropped player with the name that was typed, if any. */
  match: string | null;
  players: { id: string; name: string; color: number }[];
}

export type ServerMessage =
  | StateMessage
  | RejoinMessage
  | { type: "error"; message: string }
  | { type: "kicked" };

export type ClientMessage =
  | { type: "hello"; role: "display" }
  | { type: "hello"; role: "player"; name: string; playerId: string | null }
  | { type: "hello"; role: "player"; claim: string }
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
      type === "rejoin"
    ) {
      return data as ServerMessage;
    }
    return null;
  } catch {
    return null;
  }
}
