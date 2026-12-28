import { render, screen } from "@testing-library/react";
import { AudioProvider } from "../audio/context";
import { AudioEngine } from "../audio/engine";
import { PLAYER_COLORS } from "../components/colors";
import { players, room } from "../games/fakeout/fixtures";
import { DisplayLobby } from "./DisplayLobby";

function group(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    ...players[0]!,
    id: `p${String(i)}`,
    name: `PLAYER ${String(i)}`,
    color: i,
  }));
}

function show(count: number) {
  render(
    <AudioProvider engine={new AudioEngine()}>
      <DisplayLobby room={{ ...room, players: group(count) }} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("shows free seats up to eight", () => {
  show(3);
  expect(screen.getAllByText("Join!")).toHaveLength(5);
});

it("seats all twelve players", () => {
  show(12);
  expect(screen.queryByText("Join!")).toBeNull();
  expect(screen.getAllByRole("button", { name: /^Kick/ })).toHaveLength(12);
});

it("has a different colour for each of the twelve players", () => {
  expect(new Set(PLAYER_COLORS).size).toBe(12);
});
