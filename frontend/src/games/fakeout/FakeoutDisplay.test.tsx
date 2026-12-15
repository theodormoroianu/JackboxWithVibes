import { render, screen } from "@testing-library/react";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { FakeoutDisplay } from "./FakeoutDisplay";
import { displayView, room } from "./fixtures";
import type { FakeoutDisplayView } from "./types";

function show(view: FakeoutDisplayView) {
  render(
    <AudioProvider engine={new AudioEngine()}>
      <FakeoutDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("shows the question and who has answered", () => {
  show(displayView({ done: ["a"] }));
  expect(screen.getByText("Smells")).toBeInTheDocument();
  expect(screen.getByLabelText("done")).toBeInTheDocument();
});

it("reveals a lie with its author once the step finishes", () => {
  show(
    displayView({
      phase: "reveal",
      phaseStartedAt: Date.now() - 6500,
      reveal: [
        {
          optionId: "o1",
          text: "pizza",
          isTruth: false,
          house: false,
          pickers: ["b"],
          authors: ["a"],
          points: 500,
          likes: 2,
        },
        {
          optionId: "o0",
          text: "cat urine",
          isTruth: true,
          house: false,
          pickers: [],
          authors: [],
          points: 1000,
          likes: 0,
        },
      ],
    }),
  );
  expect(screen.getByText("pizza")).toBeInTheDocument();
  expect(screen.getByText("LIE")).toBeInTheDocument();
  expect(screen.getByText("ANA's lie")).toBeInTheDocument();
  expect(screen.getByText("♥ 2")).toBeInTheDocument();
});

it("crowns the winner", () => {
  show(displayView({ phase: "gameover", winners: ["a"], mostLiked: ["b"] }));
  expect(screen.getByText("Winner!")).toBeInTheDocument();
  expect(screen.getByText("♥ Crowd favourite: BO")).toBeInTheDocument();
});
