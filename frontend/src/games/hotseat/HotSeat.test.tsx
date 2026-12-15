import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { players, room } from "../fakeout/fixtures";
import { hDisplayView, hPlayerView } from "./fixtures";
import { HotSeatController } from "./HotSeatController";
import { HotSeatDisplay } from "./HotSeatDisplay";
import { verdictKey } from "./host";
import type { HotSeatDisplayView, HotSeatPlayerView } from "./types";

function phone(view: HotSeatPlayerView) {
  const send = vi.fn();
  render(
    <HotSeatController
      room={room}
      game={view}
      me={players[0]!}
      isVip={false}
      send={send}
    />,
  );
  return send;
}

function tv(view: HotSeatDisplayView) {
  return render(
    <AudioProvider engine={new AudioEngine()}>
      <HotSeatDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("lets the picker choose a question", async () => {
  const send = phone(
    hPlayerView({
      phase: "pick",
      isPicker: true,
      choices: ["Q1 BO?", "Q2 BO?"],
    }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Q2 BO?" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "pick", index: 1 },
  });
});

it("tells the hot seat to be honest and sends the answer", async () => {
  const send = phone(hPlayerView({ isSubject: true }));
  expect(screen.getByText(/about YOU/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Your answer"), "Daily");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "answer", text: "Daily" },
  });
});

it("guesses which answer is real", async () => {
  const send = phone(
    hPlayerView({
      phase: "guess",
      canGuess: true,
      options: [
        { id: "o0", text: "Daily" },
        { id: "o1", text: "Never" },
      ],
    }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Never" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "guess", optionId: "o1" },
  });
});

it("shows the hot seat on the big screen", () => {
  tv(hDisplayView({ phase: "intro" }));
  expect(screen.getByText("BO")).toBeInTheDocument();
  expect(screen.getByText("Now in the hot seat…")).toBeInTheDocument();
});

it("reveals one card at a time, then the points", () => {
  const view = (msAgo: number) =>
    hDisplayView({
      phase: "reveal",
      phaseStartedAt: Date.now() - msAgo,
      revealStepMs: 6000,
      reveal: [
        {
          id: "o1",
          text: "Never",
          authors: ["a"],
          guessers: ["c"],
          real: false,
        },
        {
          id: "o0",
          text: "Daily",
          authors: ["b"],
          guessers: ["a"],
          real: true,
        },
      ],
      points: { a: 1000, b: 250 },
    });
  const { unmount } = tv(view(5000));
  expect(screen.getByText("Never")).toBeInTheDocument();
  expect(screen.queryByText("Daily")).not.toBeInTheDocument();
  expect(screen.getByText("BLUFF")).toBeInTheDocument();
  expect(screen.getByText("ANA's bluff")).toBeInTheDocument();
  unmount();

  const second = tv(view(11_000));
  expect(screen.getByText("Daily")).toBeInTheDocument();
  expect(screen.getByText("REAL")).toBeInTheDocument();
  second.unmount();

  tv(view(12_500));
  expect(screen.getByText("+1000")).toBeInTheDocument();
});

it("picks the host's verdict", () => {
  const base = { subjectMissing: false, mindReaders: [] as string[] };
  const real = (guessers: string[]) => ({ real: true, guessers });
  const fake = (guessers: string[]) => ({ real: false, guessers });
  expect(verdictKey({ ...base, reveal: [real(["a", "b"]), fake([])] })).toBe(
    "everyoneKnew",
  );
  expect(verdictKey({ ...base, reveal: [real(["a"]), fake(["b"])] })).toBe(
    "someKnew",
  );
  expect(verdictKey({ ...base, reveal: [real([]), fake(["b"])] })).toBe(
    "nobodyKnew",
  );
  expect(verdictKey({ ...base, subjectMissing: true, reveal: [] })).toBe(
    "noAnswer",
  );
  expect(verdictKey({ ...base, mindReaders: ["a"], reveal: [real([])] })).toBe(
    "mindReader",
  );
});
