import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { players, room } from "../fakeout/fixtures";
import { qDisplayView, qPlayerView } from "./fixtures";
import { revealKey } from "./host";
import { QuizController } from "./QuizController";
import { QuizDisplay } from "./QuizDisplay";
import type { QuizDisplayView, QuizPlayerView } from "./types";

function phone(view: QuizPlayerView) {
  const send = vi.fn();
  render(
    <QuizController
      room={room}
      game={view}
      me={players[0]!}
      isVip={false}
      send={send}
    />,
  );
  return send;
}

function tv(view: QuizDisplayView) {
  render(
    <AudioProvider engine={new AudioEngine()}>
      <QuizDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("answers with one tap", async () => {
  const send = phone(qPlayerView());
  await userEvent.click(screen.getByRole("button", { name: /Danube/ }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "answer", optionId: "1" },
  });
});

it("hides the pick once locked in", () => {
  phone(qPlayerView({ picked: "1" }));
  expect(screen.getByText("Locked in!")).toBeInTheDocument();
  expect(screen.queryByText("Danube")).toBeNull();
});

it("tells the phone how it went", () => {
  phone(
    qPlayerView({ phase: "reveal", picked: "1", right: false, points: -500 }),
  );
  expect(screen.getByText("Wrong!")).toBeInTheDocument();
  expect(screen.getByText("−500 points")).toBeInTheDocument();
});

it("lets a player skip a question", async () => {
  const send = phone(qPlayerView());
  await userEvent.click(screen.getByRole("button", { name: /Skip/ }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "skip" },
  });
  phone(qPlayerView({ skipped: true }));
  expect(screen.getByText("Skipped")).toBeInTheDocument();
  phone(qPlayerView({ phase: "reveal", skipped: true }));
  expect(screen.getByText("You skipped")).toBeInTheDocument();
});

it("tells the slowest player they were skipped", () => {
  phone(qPlayerView({ phase: "reveal", tooSlow: true }));
  expect(screen.getByText("Too slow!")).toBeInTheDocument();
});

it("reveals the right answer, who picked what and who was too slow", () => {
  const reveal = {
    rightId: "1",
    picks: { a: "1", b: "0" },
    points: { a: 1000, b: -500 },
    skipped: ["d"],
    tooSlow: ["c"],
  };
  tv(qDisplayView({ phase: "reveal", reveal }));
  expect(screen.getByText("Danube").closest("li")).toHaveClass("is-right");
  expect(screen.getByText("Rhine").closest("li")).toHaveClass("is-wrong");
  expect(screen.getByText("+1000")).toBeInTheDocument();
  expect(screen.getByText("−500")).toBeInTheDocument();
  expect(screen.getByText(/Too slow:/)).toBeInTheDocument();
  expect(screen.getByText(/Skipped:/)).toBeInTheDocument();
  expect(revealKey(reveal)).toBe("someRight");
});

it("shows the rules and topics in the intro", () => {
  tv(qDisplayView({ phase: "intro" }));
  expect(screen.getByText("Geography")).toBeInTheDocument();
  expect(screen.getByText(/difficulty 4 of 10/)).toBeInTheDocument();
});
