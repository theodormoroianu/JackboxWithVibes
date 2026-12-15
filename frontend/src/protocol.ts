/** Wire types shared with the FastAPI backend (app/room.py). */

export interface PlayerInfo {
  id: string;
  name: string;
  color: number;
  connected: boolean;
}

export interface GameInfo {
  id: string;
  title: string;
  tagline: string;
  minPlayers: number;
  maxPlayers: number;
}

export interface RoomView {
  phase: "lobby" | "game";
  players: PlayerInfo[];
  vipId: string | null;
  games: GameInfo[];
  selectedGameId: string;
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

export type ServerMessage =
  | StateMessage
  | { type: "error"; message: string }
  | { type: "kicked" };

export type ClientMessage =
  | { type: "hello"; role: "display" }
  | { type: "hello"; role: "player"; name: string; playerId: string | null }
  | { type: "selectGame"; gameId: string }
  | { type: "startGame" }
  | { type: "backToLobby" }
  | { type: "kick"; playerId: string }
  | { type: "game"; action: { type: string } & Record<string, unknown> };

export type Send = (message: ClientMessage) => void;

export function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data !== "object" || data === null || !("type" in data)) return null;
    const { type } = data;
    if (type === "state" || type === "error" || type === "kicked") {
      return data as ServerMessage;
    }
    return null;
  } catch {
    return null;
  }
}
