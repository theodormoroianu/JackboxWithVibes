import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => {
  cleanup();
});

// jsdom has no canvas; effects that draw simply skip.
Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
  value: () => null,
});
