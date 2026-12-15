import { introKey, revealKeys } from "./host";

describe("host lines", () => {
  it("picks the intro for each round", () => {
    expect(introKey(false, 1)).toBe("round1");
    expect(introKey(false, 2)).toBe("round2");
    expect(introKey(true, 3)).toBe("final");
  });

  it("scripts a lie", () => {
    expect(
      revealKeys({ isTruth: false, house: false, pickers: ["b"] }),
    ).toEqual({
      show: "lieShown",
      verdict: "itsALie",
      author: "liarReveal",
    });
    expect(
      revealKeys({ isTruth: false, house: true, pickers: [] }).author,
    ).toBe("houseLie");
  });

  it("scripts the truth", () => {
    expect(
      revealKeys({ isTruth: true, house: false, pickers: ["b"] }).author,
    ).toBe("foundTruth");
    expect(
      revealKeys({ isTruth: true, house: false, pickers: [] }).author,
    ).toBe("nobodyFound");
  });
});
