import { thinOut } from "./world";

it("drops the points that are close together", () => {
  // (0,0) (1,0) (10,0) (10,1) (10,10)
  expect(thinOut("M0 0l1 0 9 0 0 1 0 9z", 4)).toBe("M0 0L10 0L10 10Z");
});

it("reads the file's compact numbers", () => {
  expect(thinOut("M5.5-2l10.5 0-3-9.5z", 1)).toBe("M6 -2L16 -2L13 -12Z");
});

it("drops specks, but never a whole country", () => {
  expect(thinOut("M0 0l9 0 0 9zM50 50l1 0 0 1z", 4)).toBe("M0 0L9 0L9 9Z");
  expect(thinOut("M50 50l1 0 0 1z", 4)).toBe("M50 50l1 0 0 1z");
});
