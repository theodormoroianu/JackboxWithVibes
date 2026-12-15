import { parseServerMessage, type ClientMessage, type ServerMessage } from "../protocol";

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
}

/** WebSocket wrapper that reconnects forever and re-introduces itself. */
export class RoomSocket {
  private socket: SocketLike | null = null;
  private closed = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly factory: SocketFactory;

  constructor(private readonly options: RoomSocketOptions) {
    this.factory = options.factory ?? ((url) => new WebSocket(url));
  }

  open(): void {
    this.closed = false;
    const socket = this.factory(this.options.url);
    this.socket = socket;
    socket.onopen = () => {
      this.options.onStatus(true);
      const hello = this.options.hello();
      if (hello) this.send(hello);
    };
    socket.onmessage = (ev) => {
      const message = parseServerMessage(ev.data);
      if (message) this.options.onMessage(message);
    };
    socket.onclose = () => {
      this.options.onStatus(false);
      if (!this.closed) {
        this.retryTimer = setTimeout(() => {
          this.open();
        }, this.options.retryMs ?? 1000);
      }
    };
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  close(): void {
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.socket?.close();
  }
}

export function defaultSocketUrl(loc: Location = window.location): string {
  const proto = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${loc.host}/ws`;
}
