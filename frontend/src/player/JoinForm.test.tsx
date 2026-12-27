import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { JoinForm } from "./JoinForm";
import { loadIdentity, saveIdentity } from "./identity";

it("submits a trimmed name", async () => {
  const onJoin = vi.fn();
  const onChangeRoom = vi.fn();
  render(
    <JoinForm
      initialName=""
      onJoin={onJoin}
      disabled={false}
      roomCode="KXQ"
      onChangeRoom={onChangeRoom}
    />,
  );
  const play = screen.getByRole("button", { name: "Play" });
  expect(play).toBeDisabled();
  await userEvent.type(screen.getByPlaceholderText("ENTER NAME"), "  zed ");
  await userEvent.click(play);
  expect(onJoin).toHaveBeenCalledWith("zed");
  await userEvent.click(screen.getByRole("button", { name: /Room KXQ/ }));
  expect(onChangeRoom).toHaveBeenCalled();
});

it("persists identity and survives corrupt storage", () => {
  saveIdentity({ playerId: "p1", name: "ZED" });
  expect(loadIdentity()).toEqual({ playerId: "p1", name: "ZED" });
  localStorage.setItem("partybox.identity", "{oops");
  expect(loadIdentity()).toEqual({ playerId: null, name: "" });
});
