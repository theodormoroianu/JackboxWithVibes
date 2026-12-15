import type { ControllerProps, DisplayProps, GameModule } from "../types";
import { ImpostorController } from "./ImpostorController";
import { ImpostorDisplay } from "./ImpostorDisplay";
import type { ImpostorDisplayView, ImpostorPlayerView } from "./types";

export const impostor: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "impostor" ? (
      <ImpostorDisplay game={game as ImpostorDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "impostor" ? (
      <ImpostorController game={game as ImpostorPlayerView} {...rest} />
    ) : null,
};
