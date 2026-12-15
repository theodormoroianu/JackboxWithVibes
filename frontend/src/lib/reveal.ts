/** Where the reveal animation is, purely from elapsed time (survives reloads). */
export type RevealStage = "show" | "pickers" | "verdict" | "author";

export interface RevealPosition {
  index: number;
  stage: RevealStage;
}

export function revealPosition(
  elapsedMs: number,
  stepMs: number,
  steps: number,
): RevealPosition {
  if (steps <= 0) return { index: 0, stage: "show" };
  const clamped = Math.max(0, elapsedMs);
  const index = Math.min(steps - 1, Math.floor(clamped / stepMs));
  const within =
    index === steps - 1 && clamped >= steps * stepMs
      ? 1
      : (clamped % stepMs) / stepMs;
  const stage: RevealStage =
    within < 0.2
      ? "show"
      : within < 0.45
        ? "pickers"
        : within < 0.65
          ? "verdict"
          : "author";
  return { index, stage };
}
