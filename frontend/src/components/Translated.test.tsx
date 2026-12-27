import { render, screen } from "@testing-library/react";
import { TranslationsContext } from "../lib/translations";
import { Translated } from "./Translated";

it("shows the translation under the English text", () => {
  render(
    <TranslationsContext.Provider value={{ Beach: "Plajă" }}>
      <p>
        <Translated text="Beach" />
      </p>
      <p>
        <Translated text="Castle" />
      </p>
    </TranslationsContext.Provider>,
  );
  expect(screen.getByText("Beach")).toBeVisible();
  expect(screen.getByText("Plajă")).toHaveClass("translation");
  expect(screen.getByText("Castle").textContent).toBe("Castle");
});
