import { secondsLeft, serverNow, setServerOffset } from "./clock";
import { isDisplayPath } from "./routes";

it("tracks server clock offset", () => {
  setServerOffset(10_000, 4_000);
  const now = serverNow();
  expect(now - Date.now()).toBeGreaterThanOrEqual(5_999);
  expect(now - Date.now()).toBeLessThanOrEqual(6_001);
  setServerOffset(Date.now());
});

it("rounds seconds left up and clamps at zero", () => {
  expect(secondsLeft(null, 0)).toBeNull();
  expect(secondsLeft(10_100, 0)).toBe(11);
  expect(secondsLeft(1_000, 5_000)).toBe(0);
});

it("routes /display to the shared screen", () => {
  expect(isDisplayPath("/display")).toBe(true);
  expect(isDisplayPath("/display/")).toBe(true);
  expect(isDisplayPath("/")).toBe(false);
  expect(isDisplayPath("/displayx")).toBe(false);
});
