import type { ControllerProps, DisplayProps, GameModule } from "../types";
import { SketchyController } from "./SketchyController";
import { SketchyDisplay } from "./SketchyDisplay";
import type { SketchyDisplayView, SketchyPlayerView } from "./types";

export const sketchy: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "sketchy" ? (
      <SketchyDisplay game={game as SketchyDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "sketchy" ? (
      <SketchyController game={game as SketchyPlayerView} {...rest} />
    ) : null,
};
