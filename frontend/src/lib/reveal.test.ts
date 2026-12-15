import { revealPosition } from "./reveal";

describe("revealPosition", () => {
  it("walks through stages of each step", () => {
    expect(revealPosition(0, 1000, 3)).toEqual({ index: 0, stage: "show" });
    expect(revealPosition(300, 1000, 3)).toEqual({
      index: 0,
      stage: "pickers",
    });
    expect(revealPosition(500, 1000, 3)).toEqual({
      index: 0,
      stage: "verdict",
    });
    expect(revealPosition(900, 1000, 3)).toEqual({ index: 0, stage: "author" });
    expect(revealPosition(1100, 1000, 3)).toEqual({ index: 1, stage: "show" });
  });

  it("holds on the final stage once finished", () => {
    expect(revealPosition(99_000, 1000, 3)).toEqual({
      index: 2,
      stage: "author",
    });
  });

  it("copes with clock skew and empty reveals", () => {
    expect(revealPosition(-500, 1000, 2)).toEqual({ index: 0, stage: "show" });
    expect(revealPosition(500, 1000, 0)).toEqual({ index: 0, stage: "show" });
  });
});
