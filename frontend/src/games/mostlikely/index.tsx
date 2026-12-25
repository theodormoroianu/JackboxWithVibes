import type { ControllerProps, DisplayProps, GameModule } from "../types";
import { MostLikelyController } from "./MostLikelyController";
import { MostLikelyDisplay } from "./MostLikelyDisplay";
import type { MostLikelyDisplayView, MostLikelyPlayerView } from "./types";
import "./mostlikely.css";

export const mostlikely: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "mostlikely" ? (
      <MostLikelyDisplay game={game as MostLikelyDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "mostlikely" ? (
      <MostLikelyController game={game as MostLikelyPlayerView} {...rest} />
    ) : null,
};
