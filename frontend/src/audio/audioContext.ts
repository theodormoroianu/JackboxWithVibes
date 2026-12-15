import { createContext } from "react";
import type { AudioEngine } from "./engine";

export const AudioEngineContext = createContext<AudioEngine | null>(null);
