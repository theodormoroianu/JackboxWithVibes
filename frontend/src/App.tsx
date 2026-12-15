import { DisplayApp } from "./display/DisplayApp";
import { isDisplayPath } from "./lib/routes";
import { PlayerApp } from "./player/PlayerApp";

export function App() {
  return isDisplayPath(window.location.pathname) ? (
    <DisplayApp />
  ) : (
    <PlayerApp />
  );
}
