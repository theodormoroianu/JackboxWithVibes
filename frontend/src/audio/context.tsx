import type { ReactNode } from "react";
import { AudioEngineContext } from "./audioContext";
import type { AudioEngine } from "./engine";

export function AudioProvider({
  engine,
  children,
}: {
  engine: AudioEngine;
  children: ReactNode;
}) {
  return (
    <AudioEngineContext.Provider value={engine}>
      {children}
    </AudioEngineContext.Provider>
  );
}
