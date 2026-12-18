import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { players, room } from "../games/fakeout/fixtures";
import { PlayerLobby } from "./PlayerApp";

it("lets a player change their name in the lobby", async () => {
  const send = vi.fn();
  const me = players[1]!;
  render(<PlayerLobby room={room} meId={me.id} send={send} />);
  await userEvent.click(
    screen.getByRole("button", { name: "Change your name" }),
  );
  const input = screen.getByLabelText("New name");
  expect(input).toHaveValue(me.name);
  await userEvent.clear(input);
  await userEvent.type(input, "Zed");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(send).toHaveBeenCalledWith({ type: "rename", name: "Zed" });
  expect(
    screen.getByRole("button", { name: "Change your name" }),
  ).toBeVisible();
});
