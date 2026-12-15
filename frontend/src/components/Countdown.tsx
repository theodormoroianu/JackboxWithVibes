import { useEffect, useRef } from "react";
import { secondsLeft, useServerNow } from "../lib/clock";

interface CountdownProps {
  deadline: number | null;
  onTick?: (seconds: number) => void;
  small?: boolean;
}

export function Countdown({ deadline, onTick, small = false }: CountdownProps) {
  const now = useServerNow();
  const left = secondsLeft(deadline, now);
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (left !== null && left !== last.current) {
      last.current = left;
      onTick?.(left);
    }
  }, [left, onTick]);

  if (left === null) return null;
  return (
    <div
      className={`countdown ${left <= 5 ? "countdown--urgent" : ""} ${small ? "countdown--small" : ""}`}
      role="timer"
      aria-label={`${left} seconds left`}
    >
      {left}
    </div>
  );
}
