import {
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from "../protocol";

export interface SocketLike {
  readyState: number;
  onopen: ((ev: Event) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onmessage: ((ev: MessageEvent<string>) => unknown) | null;
  send(data: string): void;
  close(): void;
}

export type SocketFactory = (url: string) => SocketLike;

const OPEN = 1;

export interface RoomSocketOptions {
  url: string;
  /** Sent on every (re)connect so the server knows who we are. */
  hello: () => ClientMessage | null;
  onMessage: (message: ServerMessage) => void;
  onStatus: (connected: boolean) => void;
  factory?: SocketFactory;
  retryMs?: number;
  /** Reconnect when an open socket has heard nothing for this long (the server pings every 5 s). */
  staleMs?: number;
  /** After the screen wakes up, reconnect if it has been quiet for this long. */
  wakeMs?: number;
}

/**
 * WebSocket wrapper that reconnects forever and re-introduces itself.
 *
 * Phones are the tricky part: after the screen locks or Wi-Fi naps, a socket can stay
 * "open" while nothing arrives any more, and it never closes by itself. The server pings
 * every few seconds, so silence means the socket is dead: we drop it and connect again,
 * which also fetches the current state.
 */
export class RoomSocket {
  private socket: SocketLike | null = null;
  private closed = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdog: ReturnType<typeof setInterval> | null = null;
  private lastHeard = 0;
  private readonly factory: SocketFactory;

  constructor(private readonly options: RoomSocketOptions) {
    this.factory = options.factory ?? ((url) => new WebSocket(url));
  }

  open(): void {
    this.closed = false;
    this.connect();
    this.watchdog ??= setInterval(() => {
      this.checkAlive(this.options.staleMs ?? 12_000);
    }, 2000);
    if (typeof window !== "undefined") {
      document.addEventListener("visibilitychange", this.onWake);
      window.addEventListener("pageshow", this.onWake);
      window.addEventListener("online", this.onWake);
    }
  }

  private connect(): void {
    const socket = this.factory(this.options.url);
    this.socket = socket;
    this.lastHeard = Date.now();
    socket.onopen = () => {
      this.lastHeard = Date.now();
      this.options.onStatus(true);
      const hello = this.options.hello();
      if (hello) this.send(hello);
    };
    socket.onmessage = (ev) => {
      this.lastHeard = Date.now();
      const message = parseServerMessage(ev.data);
      if (message) this.options.onMessage(message);
    };
    socket.onclose = () => {
      this.options.onStatus(false);
      if (!this.closed) {
        this.retryTimer = setTimeout(() => {
          this.retryTimer = null;
          this.connect();
        }, this.options.retryMs ?? 1000);
      }
    };
  }

  private readonly onWake = () => {
    if (document.visibilityState === "visible") {
      this.checkAlive(this.options.wakeMs ?? 7000);
    }
  };

  /** Drop an open socket that has gone quiet for longer than `silenceMs`. */
  checkAlive(silenceMs: number): void {
    if (this.closed || this.socket?.readyState !== OPEN) return;
    if (Date.now() - this.lastHeard > silenceMs) this.reconnect();
  }

  private reconnect(): void {
    const old = this.socket;
    if (old) {
      old.onopen = null;
      old.onmessage = null;
      old.onclose = null;
      old.close();
    }
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.options.onStatus(false);
    this.connect();
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  close(): void {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
    if (typeof window !== "undefined") {
      document.removeEventListener("visibilitychange", this.onWake);
      window.removeEventListener("pageshow", this.onWake);
      window.removeEventListener("online", this.onWake);
    }
    this.socket?.close();
  }
}

export function defaultSocketUrl(loc: Location = window.location): string {
  const proto = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${loc.host}/ws`;
}
