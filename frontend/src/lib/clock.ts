import { useEffect, useState } from "react";

let offset = 0;

/** Remember how far the server clock is ahead of ours. */
export function setServerOffset(
  serverTime: number,
  localNow: number = Date.now(),
): void {
  offset = serverTime - localNow;
}

export function serverNow(): number {
  return Date.now() + offset;
}

/** Re-renders every `intervalMs` and returns the current server time. */
export function useServerNow(intervalMs = 250): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => {
      setNow(serverNow());
    }, intervalMs);
    return () => {
      clearInterval(id);
    };
  }, [intervalMs]);
  return now;
}

export function secondsLeft(
  deadline: number | null,
  now: number,
): number | null {
  if (deadline === null) return null;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}
