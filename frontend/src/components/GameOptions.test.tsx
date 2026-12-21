import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { quizInfo, quizRoom } from "../games/quiz/fixtures";
import { optionSummary, toggleChoice } from "../lib/options";
import { GameOptionsButton } from "./GameOptions";

it("summarises and toggles options", () => {
  expect(optionSummary(quizRoom(), quizInfo)).toBe("All topics · Difficulty 4");
  const r = quizRoom({
    quiz: { topics: ["sci"], difficulty: "9", spicy: true },
  });
  expect(optionSummary(r, quizInfo)).toBe("1 topics · Difficulty 9 · 18+");
  expect(toggleChoice(["a", "b"], "a")).toEqual(["b"]);
  expect(toggleChoice(["a"], "a")).toEqual(["a"]); // never empty
  expect(toggleChoice(["a"], "b")).toEqual(["a", "b"]);
});

it("opens a popover and sends the new values", async () => {
  const send = vi.fn();
  render(
    <GameOptionsButton
      room={quizRoom()}
      game={quizInfo}
      send={send}
      placement="side"
    />,
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  await userEvent.click(
    screen.getByRole("button", { name: "Know-It-All settings" }),
  );
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Science" }));
  expect(send).toHaveBeenLastCalledWith({
    type: "setOption",
    gameId: "quiz",
    optionId: "topics",
    value: ["geo", "art"],
  });
  await userEvent.click(screen.getByRole("button", { name: "7" }));
  expect(send).toHaveBeenLastCalledWith({
    type: "setOption",
    gameId: "quiz",
    optionId: "difficulty",
    value: "7",
  });
  await userEvent.click(screen.getByRole("switch", { name: /18\+/ }));
  expect(send).toHaveBeenLastCalledWith({
    type: "setOption",
    gameId: "quiz",
    optionId: "spicy",
    value: true,
  });
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
});
