import type { RoomView, Send } from "../protocol";

/** On/off switches for the selected game's options (display or VIP). */
export function GameOptions({ room, send }: { room: RoomView; send: Send }) {
  const game = room.games.find((g) => g.id === room.selectedGameId);
  if (!game || game.options.length === 0) return null;
  const values = room.options[game.id] ?? {};
  return (
    <div className="game-options">
      {game.options.map((o) => {
        const on = values[o.id] ?? o.default;
        return (
          <button
            key={o.id}
            type="button"
            role="switch"
            aria-checked={on}
            className={`toggle ${on ? "is-on" : ""}`}
            onClick={() => {
              send({
                type: "setOption",
                gameId: game.id,
                optionId: o.id,
                value: !on,
              });
            }}
          >
            <span className="toggle__knob" aria-hidden />
            <span className="toggle__text">
              <strong>{o.label}</strong>
              {o.description && <small>{o.description}</small>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
