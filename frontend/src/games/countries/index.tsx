import type { ControllerProps, DisplayProps, GameModule } from "../types";
import { CountriesController } from "./CountriesController";
import { CountriesDisplay } from "./CountriesDisplay";
import type { CountriesDisplayView, CountriesPlayerView } from "./types";
import "./countries.css";

export const countries: GameModule = {
  Display: ({ game, ...rest }: DisplayProps) =>
    game.gameId === "countries" ? (
      <CountriesDisplay game={game as CountriesDisplayView} {...rest} />
    ) : null,
  Controller: ({ game, ...rest }: ControllerProps) =>
    game.gameId === "countries" ? (
      <CountriesController game={game as CountriesPlayerView} {...rest} />
    ) : null,
};
