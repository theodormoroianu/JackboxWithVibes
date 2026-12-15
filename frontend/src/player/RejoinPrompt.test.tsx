import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RejoinPrompt } from "./PlayerApp";

const players = [
  { id: "a", name: "ANA", color: 0 },
  { id: "b", name: "BO", color: 1 },
];

it("asks whether you are the dropped player with your name", async () => {
  const onClaim = vi.fn();
  const onCancel = vi.fn();
  render(
    <RejoinPrompt
      offer={{ type: "rejoin", match: "a", players }}
      onClaim={onClaim}
      onCancel={onCancel}
    />,
  );
  expect(screen.getByText(/ANA lost their connection/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Yes, I'm ANA" }));
  expect(onClaim).toHaveBeenCalledWith("a");
  await userEvent.click(screen.getByRole("button", { name: "BO" }));
  expect(onClaim).toHaveBeenLastCalledWith("b");
  await userEvent.click(screen.getByRole("button", { name: "No, go back" }));
  expect(onCancel).toHaveBeenCalled();
});

it("lists everyone who dropped out when the name matches nobody", () => {
  render(
    <RejoinPrompt
      offer={{ type: "rejoin", match: null, players }}
      onClaim={vi.fn()}
      onCancel={vi.fn()}
    />,
  );
  expect(screen.getByRole("button", { name: "ANA" })).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "None of these" }),
  ).toBeInTheDocument();
});
