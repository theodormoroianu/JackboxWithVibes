import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClientMessage,
  NoRoomMessage,
  RejoinMessage,
  Send,
  StateMessage,
} from "../protocol";
import { setServerOffset } from "../lib/clock";
import { setRoomInUrl } from "../lib/roomCode";
import { defaultSocketUrl, RoomSocket } from "./socket";

export interface RoomConnection {
  state: StateMessage | null;
  connected: boolean;
  error: string | null;
  kicked: boolean;
  /** Set when the server asks whether this device is a dropped-out player. */
  rejoin: RejoinMessage | null;
  /** The room the server put us in (or will, once we have a name). */
  roomCode: string | null;
  /** Set when the server doesn't know which room we want. */
  noRoom: NoRoomMessage | null;
  send: Send;
  clearError: () => void;
  dismissRejoin: () => void;
}

export function useRoom(hello: () => ClientMessage | null): RoomConnection {
  const [state, setState] = useState<StateMessage | null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kicked, setKicked] = useState(false);
  const [rejoin, setRejoin] = useState<RejoinMessage | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [noRoom, setNoRoom] = useState<NoRoomMessage | null>(null);
  const socketRef = useRef<RoomSocket | null>(null);
  const helloRef = useRef(hello);

  useEffect(() => {
    helloRef.current = hello;
  }, [hello]);

  useEffect(() => {
    const socket = new RoomSocket({
      url: defaultSocketUrl(),
      hello: () => helloRef.current(),
      onStatus: setConnected,
      onMessage: (message) => {
        switch (message.type) {
          case "state":
            setServerOffset(message.serverTime);
            setState(message);
            setRoomInUrl(message.room.code);
            if (message.you) {
              setKicked(false);
              setRejoin(null);
            }
            break;
          case "error":
            setError(message.message);
            break;
          case "rejoin":
            setRejoin(message);
            break;
          case "room":
            setRoomInUrl(message.code);
            setRoomCode(message.code);
            setNoRoom(null);
            break;
          case "noRoom":
            setState(null);
            setRoomCode(null);
            setRejoin(null);
            setNoRoom(message);
            break;
          case "kicked":
            setKicked(true);
            break;
        }
      },
    });
    socketRef.current = socket;
    socket.open();
    return () => {
      socket.close();
    };
  }, []);

  const send = useCallback<Send>((message) => {
    setError(null);
    setRejoin(null);
    socketRef.current?.send(message);
  }, []);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  const dismissRejoin = useCallback(() => {
    setRejoin(null);
  }, []);

  return {
    state,
    connected,
    error,
    kicked,
    rejoin,
    roomCode,
    noRoom,
    send,
    clearError,
    dismissRejoin,
  };
}
