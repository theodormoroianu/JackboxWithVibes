import { fakeout } from "./fakeout";
import { zinger } from "./zinger";
import type { GameModule } from "./types";

/** Frontend half of every installed game. Keys match backend GameInfo.id. */
export const GAME_MODULES: Record<string, GameModule | undefined> = {
  fakeout,
  zinger,
};
