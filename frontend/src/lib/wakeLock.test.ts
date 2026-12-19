import { renderHook } from "@testing-library/react";
import { useWakeLock } from "./wakeLock";

it("asks for a screen wake lock and releases it", async () => {
  const release = vi.fn(() => Promise.resolve());
  const sentinel = { released: false, release };
  const request = vi.fn(() => Promise.resolve(sentinel));
  Object.defineProperty(navigator, "wakeLock", {
    value: { request },
    configurable: true,
  });
  const { rerender } = renderHook(
    ({ on }) => {
      useWakeLock(on);
    },
    { initialProps: { on: false } },
  );
  expect(request).not.toHaveBeenCalled();
  rerender({ on: true });
  await vi.waitFor(() => {
    expect(request).toHaveBeenCalledWith("screen");
  });
  rerender({ on: false });
  expect(release).toHaveBeenCalled();
});
