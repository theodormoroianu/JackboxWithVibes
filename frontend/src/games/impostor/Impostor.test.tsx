import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { players, room } from "../fakeout/fixtures";
import { iDisplayView, iPlayerView } from "./fixtures";
import { ImpostorController } from "./ImpostorController";
import { ImpostorDisplay } from "./ImpostorDisplay";
import type { ImpostorDisplayView, ImpostorPlayerView } from "./types";

function phone(view: ImpostorPlayerView) {
  const send = vi.fn();
  render(
    <ImpostorController
      room={room}
      game={view}
      me={players[0]!}
      isVip={false}
      send={send}
    />,
  );
  return send;
}

function tv(view: ImpostorDisplayView) {
  render(
    <AudioProvider engine={new AudioEngine()}>
      <ImpostorDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("only shows the role while the card is held", () => {
  phone(iPlayerView());
  const card = screen.getByRole("button", { name: "Hold to see your role" });
  expect(screen.queryByText("Crew")).not.toBeInTheDocument();
  fireEvent.pointerDown(card);
  expect(screen.getByText("Crew")).toBeInTheDocument();
  expect(screen.getAllByText("Beach")).toHaveLength(2);
  fireEvent.pointerUp(card);
  expect(screen.queryByText("Crew")).not.toBeInTheDocument();
});

it("tells the impostor to find the place", () => {
  phone(iPlayerView({ role: "impostor", place: null }));
  fireEvent.pointerDown(
    screen.getByRole("button", { name: "Hold to see your role" }),
  );
  expect(screen.getByText("Impostor")).toBeInTheDocument();
  expect(screen.getByText("Figure out the place!")).toBeInTheDocument();
});

it("crosses places off locally", async () => {
  const send = phone(iPlayerView());
  const casino = screen.getByRole("button", { name: /Casino/ });
  await userEvent.click(casino);
  expect(casino).toHaveAttribute("aria-pressed", "true");
  expect(send).not.toHaveBeenCalled();
});

it("calls a vote", async () => {
  const send = phone(iPlayerView());
  await userEvent.click(screen.getByRole("button", { name: /Call a vote/ }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "callVote" },
  });
});

it("hides the call vote button when disabled", () => {
  phone(iPlayerView({ canCallVote: false }));
  expect(
    screen.queryByRole("button", { name: /Call a vote/ }),
  ).not.toBeInTheDocument();
});

it("takes a vote call back", async () => {
  const send = phone(iPlayerView({ calledVote: true, voteCallers: 1 }));
  await userEvent.click(screen.getByRole("button", { name: /tap to cancel/ }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "cancelVote" },
  });
});

it("guesses the place after confirming", async () => {
  const send = phone(iPlayerView({ role: "impostor", place: null }));
  await userEvent.click(
    screen.getByRole("button", { name: "Guess the place" }),
  );
  await userEvent.click(screen.getByRole("button", { name: /Hospital/ }));
  await userEvent.click(screen.getByRole("button", { name: "Lock it in" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "guess", place: "Hospital" },
  });
});

it("votes for a suspect", async () => {
  const send = phone(iPlayerView({ phase: "vote" }));
  await userEvent.click(screen.getByRole("button", { name: /BO/ }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "vote", suspectId: "b" },
  });
});

it("shows the places but no secrets during the discussion", () => {
  tv(iDisplayView());
  expect(
    screen.getByText("ANA asks the first question!", { exact: false }),
  ).toBeInTheDocument();
  expect(screen.getByText("Casino")).toBeInTheDocument();
  expect(screen.queryByText("IMPOSTOR")).not.toBeInTheDocument();
});

it("reveals the impostor and the place", () => {
  tv(
    iDisplayView({
      phase: "result",
      impostor: "b",
      place: "Beach",
      votes: { a: "b" },
      outcome: "caught",
      points: { a: 1250 },
    }),
  );
  expect(screen.getByText("Impostor caught!")).toBeInTheDocument();
  expect(screen.getByText("IMPOSTOR")).toBeInTheDocument();
  expect(screen.getAllByText("Beach").length).toBeGreaterThan(0);
  expect(screen.getByText("+1250")).toBeInTheDocument();
});
