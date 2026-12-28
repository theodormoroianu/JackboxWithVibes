import type { CountriesReveal, RoundKind } from "./types";

export const LETTERS = ["A", "B", "C", "D"];

/** What each round is about, for its title screen. */
export const ROUND_RULES: Record<RoundKind, string> = {
  find: "You get a country. Zoom in on your phone and tap it on the map: three tries.",
  outline: "You get a shape. Which country is it?",
  map: "A country is marked on the map. Name it.",
  neighbours: "You get all the countries it borders. Who's in the middle?",
  flag: "You get a flag. Whose is it?",
  capital: "You get a country. Name its capital.",
  capital_of: "You get a capital. Name the country.",
};

/** Key into backend/data/host.json ("countries" section). */
export function revealKey(reveal: CountriesReveal, players: number): string {
  const right = Object.keys(reveal.points).length;
  if (right === 0) return "nobodyRight";
  return right === players ? "everyoneRight" : "someRight";
}
