import type { ControllerProps, DisplayProps, GameModule } from "../types";
import { FakeoutController } from "./FakeoutController";
import { FakeoutDisplay } from "./FakeoutDisplay";
import type { FakeoutDisplayView, FakeoutPlayerView } from "./types";

export const fakeout: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "fakeout" ? (
      <FakeoutDisplay game={game as FakeoutDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "fakeout" ? (
      <FakeoutController game={game as FakeoutPlayerView} {...rest} />
    ) : null,
};
