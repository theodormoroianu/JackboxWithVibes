import { parseServerMessage } from "../protocol";
import { RoomSocket, type SocketLike } from "./socket";

class FakeSocket implements SocketLike {
  readyState = 0;
  sent: string[] = [];
  onopen: ((ev: Event) => unknown) | null = null;
  onclose: ((ev: CloseEvent) => unknown) | null = null;
  onmessage: ((ev: MessageEvent<string>) => unknown) | null = null;
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.(new Event("open"));
  }
  drop() {
    this.readyState = 3;
    this.onclose?.(new CloseEvent("close"));
  }
  receive(data: unknown) {
    this.onmessage?.(
      new MessageEvent("message", { data: JSON.stringify(data) }),
    );
  }
}

describe("RoomSocket", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("says hello on every connect and reconnects after drops", () => {
    const sockets: FakeSocket[] = [];
    const status: boolean[] = [];
    const messages: unknown[] = [];
    const rs = new RoomSocket({
      url: "ws://x/ws",
      hello: () => ({ type: "hello", role: "display", room: null }),
      onMessage: (m) => messages.push(m),
      onStatus: (s) => status.push(s),
      factory: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      retryMs: 500,
    });
    rs.open();
    sockets[0]!.open();
    expect(sockets[0]!.sent).toEqual([
      '{"type":"hello","role":"display","room":null}',
    ]);
    sockets[0]!.receive({ type: "error", message: "nope" });
    sockets[0]!.receive({ type: "bogus" });
    expect(messages).toEqual([{ type: "error", message: "nope" }]);

    sockets[0]!.drop();
    vi.advanceTimersByTime(500);
    expect(sockets).toHaveLength(2);
    sockets[1]!.open();
    expect(sockets[1]!.sent).toHaveLength(1);
    expect(status).toEqual([true, false, true]);

    rs.close();
    sockets[1]!.drop();
    vi.advanceTimersByTime(5000);
    expect(sockets).toHaveLength(2);
  });

  it("replaces a socket that goes silent, and resends hello", () => {
    const sockets: FakeSocket[] = [];
    const status: boolean[] = [];
    const rs = new RoomSocket({
      url: "ws://x/ws",
      hello: () => ({ type: "hello", role: "display", room: null }),
      onMessage: () => undefined,
      onStatus: (s) => status.push(s),
      factory: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      staleMs: 12_000,
    });
    rs.open();
    sockets[0]!.open();
    // Pings keep it alive.
    for (let i = 0; i < 6; i++) {
      vi.advanceTimersByTime(5000);
      sockets[0]!.receive({ type: "ping" });
    }
    expect(sockets).toHaveLength(1);
    // Then silence: the socket is "open" but dead.
    vi.advanceTimersByTime(14_000);
    expect(sockets).toHaveLength(2);
    expect(sockets[0]!.readyState).toBe(3);
    sockets[1]!.open();
    expect(sockets[1]!.sent).toEqual([
      '{"type":"hello","role":"display","room":null}',
    ]);
    expect(status).toEqual([true, false, true]);
    // The old socket closing late changes nothing.
    sockets[0]!.drop();
    vi.advanceTimersByTime(3000);
    expect(sockets).toHaveLength(2);
    rs.close();
  });

  it("checks the connection when the screen wakes up", () => {
    const sockets: FakeSocket[] = [];
    const rs = new RoomSocket({
      url: "ws://x/ws",
      hello: () => ({ type: "findRoom", room: null }),
      onMessage: () => undefined,
      onStatus: () => undefined,
      factory: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
      staleMs: 60_000,
      wakeMs: 7000,
    });
    rs.open();
    sockets[0]!.open();
    vi.advanceTimersByTime(8000);
    window.dispatchEvent(new Event("pageshow"));
    expect(sockets).toHaveLength(2);
    rs.close();
  });

  it("does not send while disconnected", () => {
    const sock = new FakeSocket();
    const rs = new RoomSocket({
      url: "ws://x/ws",
      hello: () => ({ type: "findRoom", room: null }),
      onMessage: () => undefined,
      onStatus: () => undefined,
      factory: () => sock,
    });
    rs.open();
    rs.send({ type: "startGame" });
    expect(sock.sent).toEqual([]);
  });
});

it("rejects malformed server messages", () => {
  expect(parseServerMessage("not json")).toBeNull();
  expect(parseServerMessage("null")).toBeNull();
  expect(parseServerMessage('{"type":"kicked"}')).toEqual({ type: "kicked" });
});
