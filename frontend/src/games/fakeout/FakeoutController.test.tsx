import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FakeoutController } from "./FakeoutController";
import { playerView, players, room } from "./fixtures";
import type { FakeoutPlayerView } from "./types";

function setup(view: FakeoutPlayerView, isVip = false) {
  const send = vi.fn();
  render(
    <FakeoutController
      room={room}
      game={view}
      me={players[0]!}
      isVip={isVip}
      send={send}
    />,
  );
  return send;
}

it("submits a lie", async () => {
  const send = setup(playerView());
  expect(screen.getByLabelText("blank")).toBeInTheDocument();
  await userEvent.type(screen.getByLabelText("Your lie"), "wet dog");
  await userEvent.click(screen.getByRole("button", { name: "Lie!" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "lie", text: "wet dog" },
  });
});

it("offers lie-for-me suggestions", async () => {
  const send = setup(playerView({ suggestions: ["hummus", "a skunk"] }));
  await userEvent.click(screen.getByRole("button", { name: "a skunk" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "lie", text: "a skunk" },
  });
});

it("waits after submitting", () => {
  setup(playerView({ lie: "wet dog" }));
  expect(screen.getByText("Lie submitted!")).toBeInTheDocument();
});

it("lets the chooser pick a category and others wait", async () => {
  const send = setup(
    playerView({ phase: "category", categories: ["Cats", "Dogs"] }),
  );
  await userEvent.click(screen.getByRole("button", { name: "Dogs" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "pickCategory", index: 1 },
  });
});

it("shows who is choosing to everyone else", () => {
  setup(playerView({ phase: "category", chooserId: "b" }));
  expect(screen.getByText("BO is choosing")).toBeInTheDocument();
});

it("chooses an answer", async () => {
  const options = [
    { id: "o0", text: "cat urine" },
    { id: "o1", text: "pizza" },
  ];
  const send = setup(playerView({ phase: "choose", options }));
  await userEvent.click(screen.getByRole("button", { name: "pizza" }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "choose", optionId: "o1" },
  });
});

it("toggles likes after choosing", async () => {
  const options = [
    { id: "o0", text: "cat urine" },
    { id: "o1", text: "pizza" },
  ];
  const send = setup(
    playerView({
      phase: "choose",
      options,
      chosenOptionId: "o1",
      liked: ["o0"],
    }),
  );
  // The pick stays listed, so a glance at the phone doesn't give it away.
  expect(screen.getByText("pizza")).toBeInTheDocument();
  expect(screen.queryByText(/lie submitted|you accused/i)).toBeNull();
  await userEvent.click(screen.getByRole("button", { pressed: true }));
  expect(send).toHaveBeenCalledWith({
    type: "game",
    action: { type: "like", optionId: "o0" },
  });
});

it("gives the VIP replay controls at game over", async () => {
  const send = setup(
    playerView({ phase: "gameover", rank: 1, score: 4000 }),
    true,
  );
  expect(screen.getByText("You win!")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Back to menu" }));
  expect(send).toHaveBeenCalledWith({ type: "backToLobby" });
});
