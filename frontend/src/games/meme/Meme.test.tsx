import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { players, room } from "../fakeout/fixtures";
import { fitText } from "./fit";
import { CLASSIC, mDisplayView, mPlayerView } from "./fixtures";
import { introKey, resultKey } from "./host";
import type { MemeDisplayView, MemePlayerView } from "./types";
import { MemeController } from "./MemeController";
import { MemeDisplay } from "./MemeDisplay";

function phone(view: MemePlayerView) {
  const send = vi.fn();
  render(
    <MemeController
      room={room}
      game={view}
      me={players[0]!}
      isVip={false}
      send={send}
    />,
  );
  return send;
}

function tv(view: MemeDisplayView) {
  return render(
    <AudioProvider engine={new AudioEngine()}>
      <MemeDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("writes a top and a bottom caption", async () => {
  const send = phone(mPlayerView());
  await userEvent.type(screen.getByLabelText("Text A"), "Me at 5am");
  await userEvent.type(screen.getByLabelText("Text B"), "Still tired");
  await userEvent.click(screen.getByRole("button", { name: "Make it a meme" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: {
      type: "write",
      fightId: "r0f0",
      captions: ["Me at 5am", "Still tired"],
    },
  });
});

it("keeps send disabled until both captions are filled", async () => {
  phone(mPlayerView());
  const button = screen.getByRole("button", { name: "Make it a meme" });
  expect(button).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Text A"), "Only top");
  expect(button).toBeDisabled();
});

it("has one lettered input per text box", async () => {
  const boxes = [0, 25, 50, 75].map((y) => ({ ...CLASSIC[0]!, y, h: 25 }));
  const send = phone(mPlayerView({ boxes }));
  for (const [name, text] of [
    ["Text A", "one"],
    ["Text B", "two"],
    ["Text C", "three"],
    ["Text D", "four"],
  ] as const)
    await userEvent.type(screen.getByLabelText(name), text);
  await userEvent.click(screen.getByRole("button", { name: "Make it a meme" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: {
      type: "write",
      fightId: "r0f0",
      captions: ["one", "two", "three", "four"],
    },
  });
});

it("shrinks text to fit its box", () => {
  const box = CLASSIC[0]!;
  const small = { ...box, w: 20, h: 10 };
  expect(fitText("hi", box, 1)).toBe(9.5);
  expect(fitText("a much longer caption than that", small, 1)).toBeLessThan(3);
  expect(fitText("unbreakable", small, 1)).toBeLessThan(
    fitText("hi", small, 1),
  );
});

it("waits once the meme is locked in", () => {
  phone(mPlayerView({ fightId: null, written: 2 }));
  expect(screen.getByText("Memes locked in!")).toBeInTheDocument();
});

it("votes for a meme", async () => {
  const send = phone(
    mPlayerView({
      phase: "vote",
      canVote: true,
      memes: [
        {
          id: "f0m0",
          captions: ["Me explaining my code", "To a rubber duck"],
        },
        { id: "f0m1", captions: ["My code", "After one comment"] },
      ],
    }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: /After one comment/ }),
  );
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "vote", memeId: "f0m1" },
  });
});

it("tells authors to sit back during their fight", () => {
  phone(mPlayerView({ phase: "vote", isAuthor: true }));
  expect(screen.getByText("Your meme is up!")).toBeInTheDocument();
});

it("shows the two memes face to face on the TV", () => {
  const { container } = tv(mDisplayView());
  expect(screen.getByText("Me explaining my code")).toBeInTheDocument();
  expect(screen.getByText("To a rubber duck")).toBeInTheDocument();
  expect(screen.getByText("Fight 1 of 2")).toBeInTheDocument();
  expect(screen.getByText("Monday mornings")).toBeInTheDocument();
  expect(
    container.querySelector('img[src="/art/memes/drake.jpg"]'),
  ).not.toBeNull();
});

it("reveals authors, points and a sweep", () => {
  tv(
    mDisplayView({
      phase: "result",
      winners: ["a"],
      sweep: true,
      results: [
        {
          author: "a",
          captions: ["Me explaining my code", "To a rubber duck"],
          voters: ["b"],
          points: 1350,
        },
        {
          author: "b",
          captions: ["My code", "After one comment"],
          voters: [],
          points: 0,
        },
      ],
    }),
  );
  expect(screen.getByText("ANA")).toBeInTheDocument();
  expect(screen.getByText("+1350")).toBeInTheDocument();
  expect(screen.getByText("SWEEP!")).toBeInTheDocument();
});

it("shows a forfeit result without a meme card", () => {
  tv(
    mDisplayView({
      phase: "result",
      forfeit: true,
      winners: ["a"],
      results: [
        {
          author: "a",
          captions: ["Me explaining my code", "To a rubber duck"],
          voters: [],
          points: 1000,
        },
        { author: "b", captions: null, voters: [], points: 0 },
      ],
    }),
  );
  expect(screen.getByText("(no meme)")).toBeInTheDocument();
});

it("explains the duels at the round intro", () => {
  tv(mDisplayView({ phase: "intro", memes: [], topic: null }));
  expect(
    screen.getByRole("heading", { name: "Round One" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Two memes")).toBeInTheDocument();
});

it("moves on to an empty form for the second meme", async () => {
  const view = (game: MemePlayerView) => (
    <MemeController
      room={room}
      game={game}
      me={players[0]!}
      isVip={false}
      send={vi.fn()}
    />
  );
  const { rerender } = render(view(mPlayerView()));
  expect(screen.getByText(/Meme 1 of 2/)).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Text A"), "first");
  rerender(view(mPlayerView({ fightId: "r0f1", written: 1 })));
  expect(screen.getByText(/Meme 2 of 2/)).toBeInTheDocument();
  expect(screen.getByLabelText("Text A")).toHaveValue("");
});

it("picks the host's lines", () => {
  expect(introKey(1)).toBe("round1");
  expect(introKey(2)).toBe("round2");
  expect(introKey(3)).toBe("round3");
  const base = { winners: ["a"], forfeit: false, sweep: false };
  expect(resultKey(base)).toBe("winner");
  expect(resultKey({ ...base, sweep: true })).toBe("sweep");
  expect(resultKey({ ...base, forfeit: true })).toBe("forfeit");
  expect(resultKey({ ...base, winners: [] })).toBe("noVotes");
  expect(resultKey({ ...base, winners: ["a", "b"] })).toBe("tie");
});
