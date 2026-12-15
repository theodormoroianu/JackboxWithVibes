import type { Send } from "../protocol";

/** VIP buttons shown on the phone when any game ends. */
export function GameOverControls({ send }: { send: Send }) {
  return (
    <div className="stack">
      <button
        type="button"
        className="big-button big-button--go"
        onClick={() => {
          send({ type: "startGame" });
        }}
      >
        Same players, new game
      </button>
      <button
        type="button"
        className="big-button"
        onClick={() => {
          send({ type: "backToLobby" });
        }}
      >
        Back to menu
      </button>
    </div>
  );
}
