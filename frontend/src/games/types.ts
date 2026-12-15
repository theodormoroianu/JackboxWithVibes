import type { ComponentType } from "react";
import type { GameViewBase, PlayerInfo, RoomView, Send } from "../protocol";

export interface DisplayProps<V extends GameViewBase = GameViewBase> {
  room: RoomView;
  game: V;
  send: Send;
}

export interface ControllerProps<V extends GameViewBase = GameViewBase> {
  room: RoomView;
  game: V;
  me: PlayerInfo;
  isVip: boolean;
  send: Send;
}

/** A game plugin: the shared screen and the phone controller. */
export interface GameModule {
  Display: ComponentType<DisplayProps>;
  Controller: ComponentType<ControllerProps>;
}
