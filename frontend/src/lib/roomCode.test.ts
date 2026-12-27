import { cleanCode, roomFromUrl, setRoomInUrl } from "./roomCode";

it("keeps three capital letters", () => {
  expect(cleanCode(" k-7x qz")).toBe("KXQ");
});

it("reads and writes the room in the address, keeping the rest", () => {
  window.history.replaceState(null, "", "/display/?a=1");
  expect(roomFromUrl()).toBeNull();
  setRoomInUrl("KXQ");
  expect(roomFromUrl()).toBe("KXQ");
  expect(window.location.pathname + window.location.search).toBe(
    "/display/?a=1&room=KXQ",
  );
});
