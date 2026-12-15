import type { ControllerProps, DisplayProps, GameModule } from "../types";
import { HotSeatController } from "./HotSeatController";
import { HotSeatDisplay } from "./HotSeatDisplay";
import type { HotSeatDisplayView, HotSeatPlayerView } from "./types";

export const hotseat: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "hotseat" ? (
      <HotSeatDisplay game={game as HotSeatDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "hotseat" ? (
      <HotSeatController game={game as HotSeatPlayerView} {...rest} />
    ) : null,
};
