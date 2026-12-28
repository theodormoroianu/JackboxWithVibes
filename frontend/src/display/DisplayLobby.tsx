import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import { useAudio } from "../audio/hooks";
import { Avatar } from "../components/Avatar";
import { GameOptionsButton } from "../components/GameOptions";
import { optionSummary } from "../lib/options";
import type { RoomView, Send } from "../protocol";

/** Free seats are shown up to this many; a bigger group shrinks them to fit them all. */
const SLOTS = 8;

export function DisplayLobby({ room, send }: { room: RoomView; send: Send }) {
  const audio = useAudio();
  const [qr, setQr] = useState("");
  const count = useRef(room.players.length);
  const selected = room.games.find((g) => g.id === room.selectedGameId);

  useEffect(() => {
    audio.music("lobby_music");
  }, [audio]);

  useEffect(() => {
    if (room.players.length > count.current) audio.sfx("join");
    count.current = room.players.length;
  }, [room.players.length, audio]);

  useEffect(() => {
    void QRCode.toDataURL(room.joinUrl, { margin: 1, width: 240 }).then(setQr);
  }, [room.joinUrl]);

  const seats = Math.max(SLOTS, room.players.length);
  const canStart =
    selected !== undefined && room.players.length >= selected.minPlayers;

  return (
    <div className="lobby">
      <h1 className="mega-title">Party Box</h1>
      <div className="lobby__body">
        <section className="panel">
          <h2 className="panel__title">Pick a game</h2>
          <ul className="game-list">
            {room.games.map((g) => (
              <li key={g.id} className="game-list__item">
                <button
                  type="button"
                  className={`game-card ${g.id === room.selectedGameId ? "is-selected" : ""}`}
                  onClick={() => {
                    send({ type: "selectGame", gameId: g.id });
                  }}
                >
                  <strong>{g.title}</strong>
                  <span>{g.tagline}</span>
                  <small>
                    {g.minPlayers}–{g.maxPlayers} players
                    {optionSummary(room, g) && ` · ${optionSummary(room, g)}`}
                  </small>
                </button>
                <GameOptionsButton
                  room={room}
                  game={g}
                  send={send}
                  placement="side"
                  onOpen={() => {
                    if (g.id !== room.selectedGameId)
                      send({ type: "selectGame", gameId: g.id });
                  }}
                />
              </li>
            ))}
          </ul>
        </section>
        <section className="panel panel--join">
          <h2 className="panel__title">Join on your phone</h2>
          {qr && (
            <img className="qr" src={qr} alt={`QR code for ${room.joinUrl}`} />
          )}
          <div className="join-url">
            {room.joinUrl.replace(/^https?:\/\//, "").replace(/\/?\?.*$/, "")}
          </div>
          <div className="room-code">
            Room code <strong>{room.code}</strong>
          </div>
        </section>
      </div>
      <ul
        className={`lobby__players ${seats > SLOTS ? "lobby__players--many" : ""}`}
      >
        {Array.from({ length: seats }, (_, i) => {
          const p = room.players[i];
          return (
            <li
              key={p?.id ?? `empty-${i}`}
              className={`seat ${p ? "seat--taken pop-in" : ""}`}
            >
              {p ? (
                <>
                  <Avatar color={p.color} size={72} label={p.name} />
                  <span>{p.name}</span>
                  {p.id === room.vipId && <span className="vip">VIP</span>}
                  <button
                    type="button"
                    className="seat__kick"
                    aria-label={`Kick ${p.name}`}
                    onClick={() => {
                      send({ type: "kick", playerId: p.id });
                    }}
                  >
                    ✕
                  </button>
                </>
              ) : (
                <span className="seat__empty">Join!</span>
              )}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className="big-button big-button--go lobby__start"
        disabled={!canStart}
        onClick={() => {
          send({ type: "startGame" });
        }}
      >
        {canStart
          ? `Everybody's in, start ${selected.title}!`
          : `Waiting for ${selected?.minPlayers ?? 2}+ players…`}
      </button>
    </div>
  );
}
