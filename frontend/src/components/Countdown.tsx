import { useEffect, useRef } from "react";
import { secondsLeft, useServerNow } from "../lib/clock";

interface CountdownProps {
  deadline: number | null;
  /** When the timer started, to draw the shrinking ring. */
  start?: number;
  onTick?: (seconds: number) => void;
  small?: boolean;
}

const R = 42;
const CIRCUMFERENCE = 2 * Math.PI * R;

export function Countdown({
  deadline,
  start,
  onTick,
  small = false,
}: CountdownProps) {
  const now = useServerNow(start === undefined ? 250 : 100);
  const left = secondsLeft(deadline, now);
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (left !== null && left !== last.current) {
      last.current = left;
      onTick?.(left);
    }
  }, [left, onTick]);

  if (left === null || deadline === null) return null;
  const total = start === undefined ? 0 : deadline - start;
  const fraction =
    total > 0 ? Math.min(1, Math.max(0, (deadline - now) / total)) : 1;
  return (
    <div
      className={`countdown ${left <= 5 ? "countdown--urgent" : ""} ${small ? "countdown--small" : ""}`}
      role="timer"
      aria-label={`${String(left)} seconds left`}
    >
      {start !== undefined && (
        <svg className="countdown__ring" viewBox="0 0 100 100" aria-hidden>
          <circle className="countdown__track" cx="50" cy="50" r={R} />
          <circle
            className="countdown__fill"
            cx="50"
            cy="50"
            r={R}
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
          />
        </svg>
      )}
      <span
        className={`countdown__num ${left > 99 ? "countdown__num--long" : ""}`}
        key={left}
      >
        {left}
      </span>
    </div>
  );
}
