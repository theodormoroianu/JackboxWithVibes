import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { players, room } from "../games/fakeout/fixtures";
import { saveIdentity } from "./identity";
import { PlayerApp } from "./PlayerApp";

class FakeWebSocket {
  static last: FakeWebSocket;
  readyState = 1;
  sent: unknown[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  constructor() {
    FakeWebSocket.last = this;
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = 3;
  }
}

function start(url: string): FakeWebSocket {
  window.history.replaceState(null, "", url);
  render(<PlayerApp />);
  act(() => FakeWebSocket.last.onopen?.());
  return FakeWebSocket.last;
}

function receive(message: unknown) {
  act(() => FakeWebSocket.last.onmessage?.({ data: JSON.stringify(message) }));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("WebSocket", FakeWebSocket);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("joins the room in the address", async () => {
  const socket = start("/?room=KXQ");
  expect(socket.sent).toEqual([{ type: "findRoom", room: "KXQ" }]);
  receive({ type: "room", code: "KXQ" });
  await userEvent.type(screen.getByPlaceholderText("ENTER NAME"), "zed");
  await userEvent.click(screen.getByRole("button", { name: "Play" }));
  expect(socket.sent[1]).toEqual({
    type: "hello",
    role: "player",
    room: "KXQ",
    name: "zed",
    playerId: null,
  });
});

it("asks for the code when several rooms are open", async () => {
  saveIdentity({ name: "ANA", playerId: null });
  const socket = start("/");
  expect(socket.sent).toMatchObject([{ type: "hello", room: null }]);
  receive({ type: "noRoom", code: null, anyOpen: true });
  await userEvent.type(screen.getByLabelText("Room code"), "kxz");
  await userEvent.click(screen.getByRole("button", { name: "Join" }));
  expect(socket.sent[1]).toMatchObject({ type: "hello", room: "KXZ" });

  receive({ type: "noRoom", code: "KXZ", anyOpen: true });
  expect(screen.getByText(/no room KXZ/)).toBeVisible();

  receive({ type: "room", code: "KXQ" });
  receive({
    type: "state",
    serverTime: Date.now(),
    you: "a",
    room: { ...room, phase: "lobby", players },
    game: null,
    translations: {},
  });
  expect(screen.getByText(/in room KXQ/)).toBeVisible();
  expect(window.location.search).toBe("?room=KXQ");
});
