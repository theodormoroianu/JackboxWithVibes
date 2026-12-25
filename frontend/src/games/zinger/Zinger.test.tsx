import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { players, room } from "../fakeout/fixtures";
import { zDisplayView, zPlayerView } from "./fixtures";
import { resultKey } from "./host";
import type { ZingerDisplayView, ZingerPlayerView } from "./types";
import { ZingerController } from "./ZingerController";
import { ZingerDisplay } from "./ZingerDisplay";

function phone(view: ZingerPlayerView) {
  const send = vi.fn();
  render(
    <ZingerController
      room={room}
      game={view}
      me={players[0]!}
      isVip={false}
      send={send}
    />,
  );
  return send;
}

function tv(view: ZingerDisplayView) {
  render(
    <AudioProvider engine={new AudioEngine()}>
      <ZingerDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("answers the next pending prompt", async () => {
  const send = phone(zPlayerView());
  expect(screen.getByText("Prompt 2 of 2")).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Your answer"), "Sweat Lodge");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "answer", matchupId: "m0", text: "Sweat Lodge" },
  });
});

it("waits when all prompts are answered", () => {
  phone(zPlayerView({ pending: [] }));
  expect(screen.getByText("All done!")).toBeInTheDocument();
});

it("lets a player write a prompt", async () => {
  const send = phone(zPlayerView({ phase: "prompt", canWrite: true }));
  await userEvent.type(
    screen.getByLabelText("Your prompt"),
    "A terrible prompt",
  );
  await userEvent.click(screen.getByRole("button", { name: "Lock in prompt" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "prompt", text: "A terrible prompt" },
  });
});

it("waits during the prompt phase when it is not your turn", () => {
  phone(zPlayerView({ phase: "prompt" }));
  expect(screen.getByText("Everyone is writing a prompt…")).toBeInTheDocument();
});

it("shows the written state after locking in a prompt", () => {
  phone(zPlayerView({ phase: "prompt", written: true }));
  expect(screen.getByText("Prompt locked in!")).toBeInTheDocument();
});

it("votes for an answer", async () => {
  const send = phone(
    zPlayerView({
      phase: "vote",
      canVote: true,
      prompt: "A bad name for a gym",
      answers: [
        { id: "m0a0", text: "Sweat Lodge" },
        { id: "m0a1", text: "Planet Fitness Lite" },
      ],
    }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Planet Fitness Lite" }),
  );
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "vote", answerId: "m0a1" },
  });
});

it("tells authors to sit back during their matchup", () => {
  phone(zPlayerView({ phase: "vote", isAuthor: true }));
  expect(screen.getByText("Your answer is up!")).toBeInTheDocument();
});

it("shows the two answers face to face", () => {
  tv(zDisplayView());
  expect(screen.getByText("Sweat Lodge")).toBeInTheDocument();
  expect(screen.getByText("Matchup 1 of 3")).toBeInTheDocument();
});

it("reveals authors, points and a sweep", () => {
  tv(
    zDisplayView({
      phase: "result",
      winners: ["a"],
      sweep: true,
      results: [
        { author: "a", text: "Sweat Lodge", voters: ["b"], points: 1350 },
        { author: "b", text: "Planet Fitness Lite", voters: [], points: 0 },
      ],
    }),
  );
  expect(screen.getByText("ANA")).toBeInTheDocument();
  expect(screen.getByText("+1350")).toBeInTheDocument();
  expect(screen.getByText("SWEEP!")).toBeInTheDocument();
});

it("picks the host's result line", () => {
  const base = { winners: ["a"], forfeit: false, sweep: false, isFinal: false };
  expect(resultKey(base)).toBe("winner");
  expect(resultKey({ ...base, sweep: true })).toBe("sweep");
  expect(resultKey({ ...base, forfeit: true })).toBe("forfeit");
  expect(resultKey({ ...base, winners: [] })).toBe("noVotes");
  expect(resultKey({ ...base, winners: ["a", "b"] })).toBe("tie");
  expect(resultKey({ ...base, winners: ["a", "b"], isFinal: true })).toBe(
    "winner",
  );
});

it("asks for three numbered answers in the final", async () => {
  const send = phone(zPlayerView({ isFinal: true, answered: 0, toAnswer: 1 }));
  const send3 = screen.getByRole("button", { name: "Send all three" });
  await userEvent.type(screen.getByLabelText("Answer 1"), "One");
  await userEvent.type(screen.getByLabelText("Answer 2"), "Two");
  expect(send3).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Answer 3"), "Three");
  await userEvent.click(send3);
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "answer", matchupId: "m0", texts: ["One", "Two", "Three"] },
  });
});

it("shows final answers one below the other", () => {
  tv(
    zDisplayView({
      isFinal: true,
      answers: [
        { id: "m0a0", text: "One\nTwo\nThree" },
        { id: "m0a1", text: "Uno\nDos\nTres" },
      ],
    }),
  );
  expect(screen.getAllByRole("list").some((l) => l.tagName === "OL")).toBe(
    true,
  );
  expect(screen.getByText("Two").tagName).toBe("LI");
  expect(screen.getByText("Tres").tagName).toBe("LI");
});
