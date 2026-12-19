import { useCallback, useMemo, useState } from "react";
import { AudioProvider } from "../audio/context";
import { useAudio, useAudioState } from "../audio/hooks";
import { AudioEngine } from "../audio/engine";
import { Backdrop } from "../components/Backdrop";
import { Fit } from "../components/Fit";
import { FullscreenButton } from "../components/FullscreenButton";
import { GAME_MODULES } from "../games/registry";
import { useWakeLock } from "../lib/wakeLock";
import { useRoom } from "../net/useRoom";
import type { ClientMessage } from "../protocol";
import { DisplayLobby } from "./DisplayLobby";

export function DisplayApp() {
  const engine = useMemo(() => new AudioEngine(), []);
  return (
    <AudioProvider engine={engine}>
      <DisplayShell />
    </AudioProvider>
  );
}

function DisplayShell() {
  const hello = useCallback(
    (): ClientMessage => ({ type: "hello", role: "display" }),
    [],
  );
  const { state, connected, error, send, clearError } = useRoom(hello);
  const audio = useAudio();
  const { unlocked } = useAudioState();
  const [started, setStarted] = useState(false);
  // The TV stays on all evening: don't let the laptop blank the screen.
  useWakeLock(started);

  const start = () => {
    setStarted(true);
    void audio.unlock();
  };

  if (!started || !unlocked) {
    return (
      <Backdrop stage tone="lobby">
        <button type="button" className="click-to-start" onClick={start}>
          <span className="mega-title">Party Box</span>
          <span className="big-button big-button--go">
            Click to start the show
          </span>
          <span className="hint">
            (Browsers need a click before playing sound.)
          </span>
        </button>
      </Backdrop>
    );
  }

  const room = state?.room;
  const game = state?.game ?? null;
  const module = game ? GAME_MODULES[game.gameId] : undefined;

  return (
    <Backdrop
      stage
      tone={game ? game.phase : "lobby"}
      theme={game ? game.gameId : "party"}
    >
      {!connected && <div className="banner">Connecting to server…</div>}
      {error && (
        <button type="button" className="toast" onClick={clearError}>
          {error}
        </button>
      )}
      {room && game && module ? (
        <>
          <module.Display room={room} game={game} send={send} />
          <button
            type="button"
            className="host-menu"
            onClick={() => {
              if (window.confirm("End this game and go back to the menu?")) {
                send({ type: "backToLobby" });
              }
            }}
          >
            ✕ Menu
          </button>
        </>
      ) : room ? (
        <Fit>
          <DisplayLobby room={room} send={send} />
        </Fit>
      ) : null}
      <AudioToggles />
    </Backdrop>
  );
}

function AudioToggles() {
  const audio = useAudio();
  const settings = useAudioState();
  return (
    <div className="audio-toggles">
      {(["music", "sfx", "voice"] as const).map((k) => (
        <button
          key={k}
          type="button"
          aria-pressed={settings[k]}
          className={settings[k] ? "" : "is-off"}
          onClick={() => {
            audio.update({ [k]: !settings[k] });
          }}
        >
          {k === "music" ? "♫" : k === "sfx" ? "🔔" : "🎙"} {k}
        </button>
      ))}
      <FullscreenButton />
    </div>
  );
}
