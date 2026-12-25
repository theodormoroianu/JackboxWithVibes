import type { ControllerProps, DisplayProps, GameModule } from "../types";
import type { MemeDisplayView, MemePlayerView } from "./types";
import { MemeController } from "./MemeController";
import { MemeDisplay } from "./MemeDisplay";

export const meme: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "meme" ? (
      <MemeDisplay game={game as MemeDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "meme" ? (
      <MemeController game={game as MemePlayerView} {...rest} />
    ) : null,
};
