import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { mDisplayView, mPlayerView, players, QUESTION, room } from "./fixtures";
import { revealKey } from "./host";
import { MostLikelyController } from "./MostLikelyController";
import { MostLikelyDisplay } from "./MostLikelyDisplay";
import type { MostLikelyDisplayView, MostLikelyPlayerView } from "./types";

function phone(view: MostLikelyPlayerView) {
  const send = vi.fn();
  render(
    <MostLikelyController
      room={room}
      game={view}
      me={players[0]!}
      isVip={false}
      send={send}
    />,
  );
  return send;
}

function tv(view: MostLikelyDisplayView) {
  return render(
    <AudioProvider engine={new AudioEngine()}>
      <MostLikelyDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

const REVEAL = [
  { id: "a", votes: 3, voters: ["b", "c", "d"] },
  { id: "b", votes: 1, voters: ["a"] },
];

it("lets a player vote for someone else", async () => {
  const send = phone(mPlayerView());
  await userEvent.click(screen.getByRole("button", { name: "CY" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "vote", targetId: "c" },
  });
});

it("lets players vote for themselves", async () => {
  const send = phone(mPlayerView());
  await userEvent.click(screen.getByRole("button", { name: "ANA (you)" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "vote", targetId: "a" },
  });
});

it("goes straight to the summary when nobody voted", () => {
  const host = vi.spyOn(AudioEngine.prototype, "host");
  tv(
    mDisplayView({
      phase: "reveal",
      phaseStartedAt: Date.now() - 500,
      reveal: [],
    }),
  );
  expect(screen.getByText("Nobody voted!")).toBeInTheDocument();
  expect(host).toHaveBeenCalledWith("mostlikely", "noVotes");
  host.mockRestore();
});

it("shows the locked-in state once voted", () => {
  phone(mPlayerView({ votedFor: "b", canVote: false }));
  expect(screen.getByText("Vote locked in!")).toBeInTheDocument();
  expect(screen.queryByText(/BO/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "CY" })).not.toBeInTheDocument();
});

it("shows the question and the vote progress on the big screen", () => {
  tv(mDisplayView({ phase: "vote", done: ["a", "b"] }));
  expect(screen.getByText(QUESTION)).toBeInTheDocument();
  expect(screen.getByText("2 of 4 have voted…")).toBeInTheDocument();
});

it("teases the question on the intro screen", () => {
  tv(mDisplayView({ phase: "intro" }));
  expect(screen.getByText("Who's most likely to…?")).toBeInTheDocument();
  expect(screen.getByText(QUESTION)).toBeInTheDocument();
  expect(screen.getByText("+100")).toBeInTheDocument();
});

it("reveals one player at a time, then the points", () => {
  const view = (msAgo: number) =>
    mDisplayView({
      phase: "reveal",
      phaseStartedAt: Date.now() - msAgo,
      revealStepMs: 4000,
      reveal: REVEAL,
      points: { b: 200, c: 200, d: 200 },
    });
  const first = tv(view(500));
  expect(screen.getByText("ANA")).toBeInTheDocument();
  expect(screen.queryByText("3 votes")).not.toBeInTheDocument();
  expect(screen.queryByText("BO")).not.toBeInTheDocument();
  first.unmount();

  const second = tv(view(2000));
  expect(screen.getByText("3 votes")).toBeInTheDocument();
  expect(screen.getByText("BO")).toBeInTheDocument();
  expect(screen.getByText("+200")).toBeInTheDocument();
  second.unmount();

  const summary = tv(view(17_000));
  expect(screen.getAllByText("+200")).toHaveLength(3);
  summary.unmount();

  tv(
    mDisplayView({
      phase: "reveal",
      phaseStartedAt: Date.now() - 17_000,
      revealStepMs: 4000,
      reveal: REVEAL,
      points: {},
    }),
  );
  expect(screen.getByText("No points this turn.")).toBeInTheDocument();
  expect(screen.queryByText("+200")).not.toBeInTheDocument();
});

it("shows the phone's own results at the reveal", () => {
  phone(
    mPlayerView({
      phase: "reveal",
      delta: 200,
      votesReceived: 3,
      reveal: REVEAL,
      score: 200,
      rank: 2,
    }),
  );
  expect(screen.getByText("+200")).toBeInTheDocument();
  expect(screen.getByText("3 votes for you")).toBeInTheDocument();
  expect(screen.getByText("#2")).toBeInTheDocument();
});

it("celebrates a win on the phone", () => {
  phone(mPlayerView({ phase: "gameover", rank: 1, score: 900 }));
  expect(screen.getByText("You win!")).toBeInTheDocument();
});

it("picks the host's verdict", () => {
  expect(revealKey({ reveal: [] })).toBe("noVotes");
  expect(revealKey({ reveal: [{ votes: 0 }, { votes: 0 }] })).toBe("noVotes");
  expect(revealKey({ reveal: [{ votes: 5 }, { votes: 3 }] })).toBe("landslide");
  expect(
    revealKey({ reveal: [{ votes: 2 }, { votes: 2 }, { votes: 1 }] }),
  ).toBe("split");
  expect(revealKey({ reveal: [{ votes: 3 }, { votes: 3 }] })).toBe("split");
});
