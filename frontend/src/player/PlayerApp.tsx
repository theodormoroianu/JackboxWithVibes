import { useCallback, useEffect, useState } from "react";
import { Avatar } from "../components/Avatar";
import { Backdrop } from "../components/Backdrop";
import { GAME_MODULES } from "../games/registry";
import { useRoom } from "../net/useRoom";
import type { ClientMessage, RoomView, Send } from "../protocol";
import { loadIdentity, saveIdentity } from "./identity";
import { JoinForm } from "./JoinForm";

export function PlayerApp() {
  const [initialName] = useState(() => loadIdentity().name);
  // Read storage at (re)connect time so a dropped phone rejoins as the same player.
  const hello = useCallback((): ClientMessage | null => {
    const { name, playerId } = loadIdentity();
    return name ? { type: "hello", role: "player", name, playerId } : null;
  }, []);
  const { state, connected, error, kicked, send, clearError } = useRoom(hello);
  const you = kicked ? null : (state?.you ?? null);

  useEffect(() => {
    if (state?.you) saveIdentity({ ...loadIdentity(), playerId: state.you });
  }, [state?.you]);

  const join = (name: string) => {
    saveIdentity({ playerId: null, name });
    send({ type: "hello", role: "player", name, playerId: null });
  };

  const room = state?.room;
  const me = room?.players.find((p) => p.id === you);
  const game = state?.game ?? null;
  const module = game ? GAME_MODULES[game.gameId] : undefined;

  let body;
  if (!me || !room) {
    body = <JoinForm initialName={initialName} onJoin={join} disabled={!connected} />;
  } else if (game && module) {
    body = (
      <module.Controller room={room} game={game} me={me} isVip={room.vipId === me.id} send={send} />
    );
  } else {
    body = <PlayerLobby room={room} meId={me.id} send={send} />;
  }

  return (
    <Backdrop tone={me ? `p${me.color}` : "purple"}>
      <div className="phone">
        {!connected && <div className="banner">Reconnecting…</div>}
        {kicked && !me && <div className="banner">You were removed from the room.</div>}
        {error && (
          <button type="button" className="toast" onClick={clearError}>
            {error}
          </button>
        )}
        {body}
      </div>
    </Backdrop>
  );
}

function PlayerLobby({ room, meId, send }: { room: RoomView; meId: string; send: Send }) {
  const me = room.players.find((p) => p.id === meId);
  const isVip = room.vipId === meId;
  const selected = room.games.find((g) => g.id === room.selectedGameId);
  const enough = selected !== undefined && room.players.length >= selected.minPlayers;
  return (
    <div className="stack pop-in">
      {me && <Avatar color={me.color} size={140} label={me.name} />}
      <h2 className="controller__title">{me?.name}</h2>
      {isVip ? (
        <>
          <p className="hint">You're the VIP! Pick a game and start when everyone's in.</p>
          <select
            className="text-input"
            aria-label="Game"
            value={room.selectedGameId}
            onChange={(e) => {
              send({ type: "selectGame", gameId: e.target.value });
            }}
          >
            {room.games.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="big-button big-button--go"
            disabled={!enough}
            onClick={() => {
              send({ type: "startGame" });
            }}
          >
            {enough ? "Everybody's in" : `Need ${selected?.minPlayers ?? 2} players`}
          </button>
        </>
      ) : (
        <p className="hint">Waiting for the VIP to start {selected?.title ?? "the game"}…</p>
      )}
      <p className="hint">{room.players.length} player(s) in the room</p>
    </div>
  );
}
