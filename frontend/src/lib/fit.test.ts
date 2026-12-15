import { fitScale } from "./fit";

it("only ever shrinks content to fit", () => {
  expect(fitScale(800, 400)).toBe(1);
  expect(fitScale(800, 1600)).toBe(0.5);
  expect(fitScale(0, 100)).toBe(1);
});
