import type { ControllerProps, DisplayProps, GameModule } from "../types";
import type { ZingerDisplayView, ZingerPlayerView } from "./types";
import { ZingerController } from "./ZingerController";
import { ZingerDisplay } from "./ZingerDisplay";

export const zinger: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "zinger" ? (
      <ZingerDisplay game={game as ZingerDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "zinger" ? (
      <ZingerController game={game as ZingerPlayerView} {...rest} />
    ) : null,
};
