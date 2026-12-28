import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AudioProvider } from "../../audio/context";
import { AudioEngine } from "../../audio/engine";
import { CountriesController } from "./CountriesController";
import { CountriesDisplay } from "./CountriesDisplay";
import {
  cDisplayView,
  clue,
  cPlayerView,
  players,
  REVEAL,
  room,
} from "./fixtures";
import { revealKey } from "./host";
import type { CountriesDisplayView, CountriesPlayerView } from "./types";

// jsdom has no canvas: the map is replaced by one button per country.
vi.mock("./TapMap", () => ({
  TapMap: ({
    onPick,
    wrong,
  }: {
    onPick: (code: string) => void;
    wrong: string[];
  }) => (
    <div data-testid="map" data-wrong={wrong.join()}>
      {["TD", "NE"].map((c) => (
        <button
          key={c}
          onClick={() => {
            onPick(c);
          }}
        >
          {c}
        </button>
      ))}
    </div>
  ),
}));

beforeEach(() => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({ width: 3700, height: 2400, lands: [], dots: {} }),
        ),
      ),
    ),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function phone(view: CountriesPlayerView) {
  const send = vi.fn();
  const ui = (v: CountriesPlayerView) => (
    <CountriesController
      room={room}
      game={v}
      me={players[0]!}
      isVip={false}
      send={send}
    />
  );
  const { rerender } = render(ui(view));
  return {
    send,
    update: (v: CountriesPlayerView) => {
      rerender(ui(v));
    },
  };
}

function tv(view: CountriesDisplayView) {
  return render(
    <AudioProvider engine={new AudioEngine()}>
      <CountriesDisplay room={room} game={view} send={vi.fn()} />
    </AudioProvider>,
  );
}

it("sends a typed guess, and empties the box only after a real wrong guess", async () => {
  const { send, update } = phone(cPlayerView());
  const box = () => screen.getByLabelText("Your answer");
  await userEvent.type(box(), "Hungary{Enter}");
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "guess", questionId: 7, text: "Hungary" },
  });
  update(cPlayerView({ worth: 800 })); // a hint came
  expect(box()).toHaveValue("Hungary");
  update(cPlayerView({ misses: [{ text: "Hungary", code: "HU" }] }));
  expect(box()).toHaveValue("");
  expect(screen.getByText("Not Hungary")).toBeInTheDocument();
});

it("asks for a hint once", async () => {
  const { send, update } = phone(cPlayerView());
  await userEvent.click(
    screen.getByRole("button", { name: "Next hint, please" }),
  );
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "hint", questionId: 7 },
  });
  update(cPlayerView({ wantsHint: true }));
  expect(screen.getByRole("button", { name: /Waiting/ })).toBeDisabled();
});

it("offers the four choices as buttons", async () => {
  const { send } = phone(
    cPlayerView({
      input: "choices",
      hintsLeft: 0,
      clues: [
        clue({ kind: "choices", items: ["Peru", "Chile", "Bolivia", "Cuba"] }),
      ],
    }),
  );
  expect(screen.queryByLabelText("Your answer")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /Bolivia/ }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "choose", questionId: 7, index: 2 },
  });
});

it("picks a country on the map and sends it only when confirmed", async () => {
  const view = cPlayerView({
    roundKind: "find",
    input: "map",
    triesLeft: 3,
    clues: [clue({ kind: "name", text: "Chad" })],
  });
  const { send, update } = phone(view);
  expect(screen.getByText("Chad")).toBeInTheDocument();
  await userEvent.click(await screen.findByRole("button", { name: "NE" }));
  expect(send).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "It's this one!" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "tap", questionId: 7, code: "NE" },
  });
  update({
    ...view,
    misses: [{ text: "Niger", code: "NE" }],
    triesLeft: 2,
    worth: 800,
  });
  expect(screen.getByTestId("map")).toHaveAttribute("data-wrong", "NE");
  expect(
    screen.getByRole("button", { name: "Tap the country" }),
  ).toBeDisabled();
  expect(screen.getByText("2 tries left · worth 800")).toBeInTheDocument();
});

it("doesn't show the answer on a phone that got it", () => {
  phone(cPlayerView({ solved: true, points: 1100, input: null }));
  expect(screen.getByText("You got it!")).toBeInTheDocument();
  expect(screen.getByText("+1100")).toBeInTheDocument();
});

it("piles up the hints on the TV", () => {
  tv(
    cDisplayView({
      worth: 400,
      hintsLeft: 1,
      clues: [
        ...cDisplayView().clues,
        clue({
          kind: "region",
          text: "Eastern Europe",
          note: "About 19 million",
        }),
        clue({ kind: "flag", flag: "abc.svg" }),
        clue({ kind: "letters", text: "R__a___" }),
      ],
    }),
  );
  expect(screen.getByText("Worth 400")).toBeInTheDocument();
  expect(screen.getByLabelText("Outline of a country")).toBeInTheDocument();
  expect(screen.getByText("Eastern Europe")).toBeInTheDocument();
  expect(screen.getByAltText("Flag")).toHaveAttribute(
    "src",
    "/art/countries/flags/abc.svg",
  );
  expect(screen.getByLabelText("R__a___")).toBeInTheDocument();
});

it("says so when a country has no land borders", () => {
  tv(
    cDisplayView({
      roundKind: "find",
      clues: [
        clue({ kind: "name", text: "Iceland" }),
        clue({ kind: "neighbours" }),
      ],
    }),
  );
  expect(screen.getByText("No land borders")).toBeInTheDocument();
});

it("reveals the answer, the points and the wrong guesses", () => {
  tv(cDisplayView({ phase: "reveal", reveal: REVEAL }));
  expect(screen.getByRole("heading", { name: "Romania" })).toBeInTheDocument();
  expect(screen.getByText(/Bucharest/)).toBeInTheDocument();
  expect(screen.getByText("+1100")).toBeInTheDocument();
  expect(screen.getByText("Hungary, Moldova?")).toBeInTheDocument();
});

it("leads with the capital when that was the question", () => {
  tv(cDisplayView({ phase: "reveal", roundKind: "capital", reveal: REVEAL }));
  expect(
    screen.getByRole("heading", { name: "Bucharest" }),
  ).toBeInTheDocument();
});

it("picks the host's verdict", () => {
  expect(revealKey({ ...REVEAL, points: {} }, 2)).toBe("nobodyRight");
  expect(revealKey(REVEAL, 2)).toBe("someRight");
  expect(revealKey({ ...REVEAL, points: { a: 1, b: 1 } }, 2)).toBe(
    "everyoneRight",
  );
});
