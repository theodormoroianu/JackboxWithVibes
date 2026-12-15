import { pick, revealLines, stockLines } from "./host";
import { revealPosition } from "./reveal";

describe("revealPosition", () => {
  it("walks through stages of each step", () => {
    expect(revealPosition(0, 1000, 3)).toEqual({ index: 0, stage: "show" });
    expect(revealPosition(300, 1000, 3)).toEqual({ index: 0, stage: "pickers" });
    expect(revealPosition(500, 1000, 3)).toEqual({ index: 0, stage: "verdict" });
    expect(revealPosition(900, 1000, 3)).toEqual({ index: 0, stage: "author" });
    expect(revealPosition(1100, 1000, 3)).toEqual({ index: 1, stage: "show" });
  });

  it("holds on the final stage once finished", () => {
    expect(revealPosition(99_000, 1000, 3)).toEqual({ index: 2, stage: "author" });
  });

  it("copes with clock skew and empty reveals", () => {
    expect(revealPosition(-500, 1000, 2)).toEqual({ index: 0, stage: "show" });
    expect(revealPosition(500, 1000, 0)).toEqual({ index: 0, stage: "show" });
  });
});

it("pick chooses deterministically with a given rng", () => {
  expect(pick(["a", "b", "c"], () => 0.99)).toBe("c");
  expect(() => pick([])).toThrow();
});

describe("host script", () => {
  const names = (ids: string[]) => ids.join(" and ");
  const first = () => 0;

  it("writes lines for a lie", () => {
    const lines = revealLines(
      { text: "pizza", isTruth: false, house: false, pickers: ["BO"], authors: ["ANA"] },
      names,
      first,
    );
    expect(lines).toEqual({
      show: "BO went with... pizza.",
      verdict: "It's a lie!",
      author: "That lie came from ANA!",
    });
  });

  it("writes lines for the truth", () => {
    const found = revealLines(
      { text: "cat urine", isTruth: true, house: false, pickers: ["BO"], authors: [] },
      names,
      first,
    );
    expect(found.verdict).toBe("cat urine!");
    expect(found.author).toContain("BO");
    const missed = revealLines({ ...{ text: "x", house: false, authors: [] }, isTruth: true, pickers: [] }, names, first);
    expect(missed.author).toBe("Nobody found the truth. Wow.");
  });

  it("prepares stock lines for every player", () => {
    const lines = stockLines(["ANA", "BO"]);
    expect(lines.filter((l) => l.includes("ANA"))).toHaveLength(3);
    expect(lines).toContain("Lies! All lies!");
  });
});
