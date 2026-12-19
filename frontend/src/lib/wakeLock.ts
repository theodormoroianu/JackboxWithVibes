import { useEffect } from "react";

/**
 * Keep the screen awake while `active` (Screen Wake Lock API: Chrome, Edge,
 * Safari 16.4+). The browser drops the lock whenever the tab is hidden, so it
 * is asked for again each time the page becomes visible.
 */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    // A function, so the check after `await` sees updates made meanwhile.
    const gone = () => cancelled;

    const acquire = async () => {
      if (gone() || document.visibilityState !== "visible") return;
      if (lock && !lock.released) return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (gone()) void lock.release();
      } catch {
        /* refused (e.g. low battery); try again on the next visibility change */
      }
    };
    const onVisible = () => {
      void acquire();
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      if (lock && !lock.released) void lock.release();
    };
  }, [active]);
}
