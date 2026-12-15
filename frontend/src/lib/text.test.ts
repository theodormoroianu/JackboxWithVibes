import { listNames, splitQuestion } from "./text";

describe("splitQuestion", () => {
  it("splits around blanks", () => {
    expect(splitQuestion("Laptops smelled like <BLANK>.")).toEqual([
      { kind: "text", value: "Laptops smelled like " },
      { kind: "blank", value: "" },
      { kind: "text", value: "." },
    ]);
  });

  it("handles questions without blanks", () => {
    expect(splitQuestion("Queen's original name.")).toEqual([
      { kind: "text", value: "Queen's original name." },
    ]);
  });
});

it("joins names naturally", () => {
  expect(listNames([])).toBe("");
  expect(listNames(["ANA"])).toBe("ANA");
  expect(listNames(["ANA", "BO", "CY"])).toBe("ANA, BO and CY");
});
