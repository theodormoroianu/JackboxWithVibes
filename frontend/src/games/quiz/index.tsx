import type { ControllerProps, DisplayProps, GameModule } from "../types";
import { QuizController } from "./QuizController";
import { QuizDisplay } from "./QuizDisplay";
import type { QuizDisplayView, QuizPlayerView } from "./types";

export const quiz: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "quiz" ? (
      <QuizDisplay game={game as QuizDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "quiz" ? (
      <QuizController game={game as QuizPlayerView} {...rest} />
    ) : null,
};
