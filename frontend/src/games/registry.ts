import { countries } from "./countries";
import { fakeout } from "./fakeout";
import { hotseat } from "./hotseat";
import { impostor } from "./impostor";
import { meme } from "./meme";
import { mostlikely } from "./mostlikely";
import { quiz } from "./quiz";
import { sketchy } from "./sketchy";
import { zinger } from "./zinger";
import type { GameModule } from "./types";

/** Frontend half of every installed game. Keys match backend GameInfo.id. */
export const GAME_MODULES: Record<string, GameModule | undefined> = {
  fakeout,
  zinger,
  hotseat,
  impostor,
  sketchy,
  quiz,
  countries,
  meme,
  mostlikely,
};
