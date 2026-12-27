import { useCallback, useEffect, useState } from "react";
import { Avatar } from "../components/Avatar";
import { Backdrop } from "../components/Backdrop";
import { Fit } from "../components/Fit";
import { GameOptionsButton } from "../components/GameOptions";
import { optionSummary } from "../lib/options";
import { GAME_MODULES } from "../games/registry";
import { roomFromUrl, setRoomInUrl } from "../lib/roomCode";
import { TranslationsContext } from "../lib/translations";
import { useRoom } from "../net/useRoom";
import type {
  ClientMessage,
  NoRoomMessage,
  RejoinMessage,
  RoomView,
  Send,
} from "../protocol";
import { CodeForm } from "./CodeForm";
import { loadIdentity, saveIdentity } from "./identity";
import { JoinForm, MAX_NAME } from "./JoinForm";

export function PlayerApp() {
  const [initialName] = useState(() => loadIdentity().name);
  const [changingRoom, setChangingRoom] = useState(false);
  // Read the address and storage at (re)connect time so a dropped phone returns to its
  // room as the same player.
  const hello = useCallback((): ClientMessage => {
    const { name, playerId } = loadIdentity();
    const room = roomFromUrl();
    return name
      ? { type: "hello", role: "player", room, name, playerId }
      : { type: "findRoom", room };
  }, []);
  const {
    state,
    connected,
    error,
    kicked,
    rejoin,
    roomCode,
    noRoom,
    send,
    clearError,
    dismissRejoin,
  } = useRoom(hello);
  const you = kicked ? null : (state?.you ?? null);

  useEffect(() => {
    if (state?.you) saveIdentity({ ...loadIdentity(), playerId: state.you });
  }, [state?.you]);

  const join = (name: string) => {
    saveIdentity({ playerId: null, name });
    send({
      type: "hello",
      role: "player",
      room: roomCode,
      name,
      playerId: null,
    });
  };

  const claim = (playerId: string) => {
    send({ type: "hello", role: "player", room: roomCode, claim: playerId });
  };

  const enterRoom = (code: string) => {
    setChangingRoom(false);
    setRoomInUrl(code);
    send(hello());
  };

  const room = state?.room;
  const me = room?.players.find((p) => p.id === you);

  // Remember the name the server settled on, e.g. after a rename.
  useEffect(() => {
    if (me?.name) saveIdentity({ ...loadIdentity(), name: me.name });
  }, [me?.name]);
  const game = state?.game ?? null;
  const module = game ? GAME_MODULES[game.gameId] : undefined;

  let body;
  if (!me && (noRoom || changingRoom)) {
    body = (
      <CodeForm
        hint={noRoomHint(noRoom)}
        onSubmit={enterRoom}
        disabled={!connected}
      />
    );
  } else if (!me && !roomCode) {
    body = <p className="hint join-form">Looking for your game…</p>;
  } else if (rejoin && !me) {
    body = (
      <RejoinPrompt offer={rejoin} onClaim={claim} onCancel={dismissRejoin} />
    );
  } else if (!me || !room) {
    body = (
      <JoinForm
        initialName={initialName}
        onJoin={join}
        disabled={!connected}
        roomCode={roomCode ?? ""}
        onChangeRoom={() => {
          setChangingRoom(true);
        }}
      />
    );
  } else if (game && module) {
    body = (
      <TranslationsContext.Provider value={state.translations}>
        <module.Controller
          room={room}
          game={game}
          me={me}
          isVip={room.vipId === me.id}
          send={send}
        />
      </TranslationsContext.Provider>
    );
  } else {
    body = <PlayerLobby room={room} meId={me.id} send={send} />;
  }

  return (
    <Backdrop tone={me ? `p${me.color}` : "purple"}>
      <div className="phone">
        {!connected && <div className="banner">Reconnecting…</div>}
        {kicked && !me && (
          <div className="banner">You were removed from the room.</div>
        )}
        {error && (
          <button type="button" className="toast" onClick={clearError}>
            {error}
          </button>
        )}
        <Fit className="fit--phone">{body}</Fit>
      </div>
    </Backdrop>
  );
}

function noRoomHint(noRoom: NoRoomMessage | null): string {
  if (noRoom?.code) return `There's no room ${noRoom.code} right now.`;
  if (noRoom && !noRoom.anyOpen)
    return "No game is on yet. Open /display/ on the TV to start one.";
  return "It's on the TV, next to the QR code.";
}

export function PlayerLobby({
  room,
  meId,
  send,
}: {
  room: RoomView;
  meId: string;
  send: Send;
}) {
  const me = room.players.find((p) => p.id === meId);
  const isVip = room.vipId === meId;
  const selected = room.games.find((g) => g.id === room.selectedGameId);
  const enough =
    selected !== undefined && room.players.length >= selected.minPlayers;
  return (
    <div className="stack pop-in">
      {me && <Avatar color={me.color} size={140} label={me.name} />}
      {me && <NameEditor name={me.name} send={send} />}
      {isVip ? (
        <>
          <p className="hint">
            You're the VIP! Pick a game and start when everyone's in.
          </p>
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
          {selected && selected.options.length > 0 && (
            <div className="phone-options">
              <GameOptionsButton
                room={room}
                game={selected}
                send={send}
                placement="sheet"
                label="Settings"
              />
              <small className="hint">{optionSummary(room, selected)}</small>
            </div>
          )}
          <button
            type="button"
            className="big-button big-button--go"
            disabled={!enough}
            onClick={() => {
              send({ type: "startGame" });
            }}
          >
            {enough
              ? "Everybody's in"
              : `Need ${selected?.minPlayers ?? 2} players`}
          </button>
        </>
      ) : (
        <p className="hint">
          Waiting for the VIP to start {selected?.title ?? "the game"}…
        </p>
      )}
      <p className="hint">
        {room.players.length} player(s) in room {room.code}
      </p>
    </div>
  );
}

function NameEditor({ name, send }: { name: string; send: Send }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <button
        type="button"
        className="name-button"
        aria-label="Change your name"
        onClick={() => {
          setDraft(name);
        }}
      >
        <span className="controller__title">{name}</span>
        <span className="name-button__pencil">✏️ edit</span>
      </button>
    );
  }
  const clean = draft.trim();
  return (
    <form
      className="name-edit"
      onSubmit={(e) => {
        e.preventDefault();
        if (clean && clean.toUpperCase() !== name)
          send({ type: "rename", name: clean });
        setDraft(null);
      }}
    >
      <input
        className="text-input"
        value={draft}
        maxLength={MAX_NAME}
        autoFocus
        autoComplete="nickname"
        autoCapitalize="characters"
        aria-label="New name"
        onChange={(e) => {
          setDraft(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setDraft(null);
        }}
      />
      <button
        type="submit"
        className="big-button big-button--go"
        disabled={!clean}
      >
        Save
      </button>
    </form>
  );
}

/** Shown when joining mid-game from a new device while some players' phones are gone. */
export function RejoinPrompt({
  offer,
  onClaim,
  onCancel,
}: {
  offer: RejoinMessage;
  onClaim: (playerId: string) => void;
  onCancel: () => void;
}) {
  const match = offer.players.find((p) => p.id === offer.match);
  const others = offer.players.filter((p) => p !== match);
  return (
    <div className="join-form stack pop-in">
      <h1 className="controller__title">A game is in progress</h1>
      {match ? (
        <>
          <p className="hint">
            {match.name} lost their connection. Is that you?
          </p>
          <button
            type="button"
            className="big-button big-button--go"
            onClick={() => {
              onClaim(match.id);
            }}
          >
            Yes, I'm {match.name}
          </button>
        </>
      ) : (
        <p className="hint">
          These players lost their connection. Are you one of them?
        </p>
      )}
      {others.length > 0 && (
        <div className="rejoin-list">
          {others.map((p) => (
            <button
              key={p.id}
              type="button"
              className="rejoin-list__item"
              onClick={() => {
                onClaim(p.id);
              }}
            >
              <Avatar color={p.color} size={36} label="" />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}
      <button type="button" className="big-button" onClick={onCancel}>
        {match ? "No, go back" : "None of these"}
      </button>
    </div>
  );
}
