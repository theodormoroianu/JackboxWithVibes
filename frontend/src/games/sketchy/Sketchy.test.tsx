import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { players, room } from "../fakeout/fixtures";
import { LINE, sDisplayView, sPlayerView } from "./fixtures";
import { strokePath } from "./strokes";
import { SketchyController } from "./SketchyController";
import { verdictKey } from "./host";
import { SketchyDisplay } from "./SketchyDisplay";
import type { SketchyDisplayView, SketchyPlayerView } from "./types";

function phone(view: SketchyPlayerView) {
  const send = vi.fn();
  render(
    <SketchyController
      room={room}
      game={view}
      me={players[0]!}
      isVip={false}
      send={send}
    />,
  );
  return send;
}

function tv(view: SketchyDisplayView) {
  return render(
    <AudioProvider engine={new AudioEngine()}>
      <SketchyDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

function stubBox(el: HTMLElement) {
  el.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 200, height: 200 }) as DOMRect;
}

it("turns stroke points into a path, with a dot for a tap", () => {
  expect(strokePath([1, 2, 3, 4, 5, 6])).toBe("M1 2L3 4L5 6");
  expect(strokePath([7, 8])).toBe("M7 8l0 0.1");
});

it("shows the secret prompt, sends drafts and then the finished drawing", async () => {
  const send = phone(sPlayerView());
  expect(screen.getByText("A cat filing its taxes")).toBeInTheDocument();
  const done = screen.getByRole("button", { name: "Done" });
  expect(done).toBeDisabled();
  const surface = screen.getByTestId("draw-surface");
  stubBox(surface);
  fireEvent.pointerDown(surface, { clientX: 20, clientY: 20, pointerId: 1 });
  fireEvent.pointerMove(surface, { clientX: 100, clientY: 150, pointerId: 1 });
  fireEvent.pointerUp(surface, { pointerId: 1 });
  const stroke = { ink: 0, size: 0, points: [100, 100, 500, 750] };
  expect(send).toHaveBeenLastCalledWith({
    type: "game",
    action: { type: "sketch", strokes: [stroke] },
  });
  await userEvent.click(done);
  expect(send).toHaveBeenLastCalledWith({
    type: "game",
    action: { type: "sketch", strokes: [stroke], done: true },
  });
});

it("restores the draft after a reload and can undo it", async () => {
  const send = phone(sPlayerView({ draft: [LINE] }));
  expect(screen.getByRole("button", { name: "Done" })).toBeEnabled();
  await userEvent.click(screen.getByRole("button", { name: /Undo/ }));
  expect(send).toHaveBeenLastCalledWith({
    type: "game",
    action: { type: "sketch", strokes: [] },
  });
  expect(screen.getByRole("button", { name: "Done" })).toBeDisabled();
});

it("writes a title, but not for your own drawing", async () => {
  const send = phone(sPlayerView({ phase: "write" }));
  await userEvent.type(screen.getByLabelText("Your title"), "Taxing cat");
  await userEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "title", text: "Taxing cat" },
  });
});

it("tells the artist to keep a straight face", () => {
  phone(sPlayerView({ phase: "write", isArtist: true }));
  expect(screen.getByText("That's your drawing!")).toBeInTheDocument();
});

it("votes for a title", async () => {
  const send = phone(
    sPlayerView({
      phase: "guess",
      canGuess: true,
      options: [
        { id: "o1", text: "Taxing cat" },
        { id: "o2", text: "A cat filing its taxes" },
      ],
    }),
  );
  await userEvent.click(
    screen.getByRole("button", { name: "A cat filing its taxes" }),
  );
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "guess", optionId: "o2" },
  });
});

it("shows the drawing with its artist on the big screen", () => {
  tv(sDisplayView());
  expect(
    screen.getByRole("img", { name: /Drawing by BO/ }),
  ).toBeInTheDocument();
  expect(screen.getByText(/Drawing 1 of 3/)).toBeInTheDocument();
});

it("reveals fakes, then the real title, then points", () => {
  const reveal = [
    {
      id: "f",
      text: "Taxing cat",
      authors: ["a"],
      guessers: ["c"],
      real: false,
      decoy: false,
    },
    {
      id: "r",
      text: "A cat filing its taxes",
      authors: [],
      guessers: [],
      real: true,
      decoy: false,
    },
  ];
  const start = Date.now();
  const view = tv(
    sDisplayView({ phase: "reveal", reveal, phaseStartedAt: start - 5000 }),
  );
  expect(screen.getByText("Taxing cat")).toBeInTheDocument();
  expect(screen.getByText(/fake title/)).toBeInTheDocument();
  view.rerender(
    <AudioProvider engine={new AudioEngine()}>
      <SketchyDisplay
        room={room}
        game={sDisplayView({
          phase: "reveal",
          reveal,
          points: { a: 500 },
          phaseStartedAt: start - 12500,
        })}
        send={vi.fn()}
      />
    </AudioProvider>,
  );
  expect(screen.getByText("+500")).toBeInTheDocument();
  expect(verdictKey({ reveal })).toBe("nobodyKnew");
});
