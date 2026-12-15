import { useContext, useSyncExternalStore } from "react";
import { AudioEngineContext } from "./audioContext";
import type { AudioEngine, AudioSettings } from "./engine";

export function useAudio(): AudioEngine {
  const engine = useContext(AudioEngineContext);
  if (!engine) throw new Error("useAudio must be used inside <AudioProvider>");
  return engine;
}

/** Re-render when settings or unlock state change. */
export function useAudioState(): AudioSettings & { unlocked: boolean } {
  const engine = useAudio();
  const snapshot = useSyncExternalStore(
    (cb) => engine.subscribe(cb),
    () => JSON.stringify({ ...engine.settings, unlocked: engine.unlocked }),
  );
  return JSON.parse(snapshot) as AudioSettings & { unlocked: boolean };
}
