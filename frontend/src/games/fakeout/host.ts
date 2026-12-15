/**
 * What the host says, as keys into backend/data/host.json ("fakeout" section).
 * Lines never contain names or player text: everything is recorded ahead of time.
 */

export interface StepKeys {
  show: string;
  verdict: string;
  author: string;
}

interface StepLike {
  isTruth: boolean;
  house: boolean;
  pickers: string[];
}

export function introKey(isFinal: boolean, multiplier: number): string {
  if (isFinal) return "final";
  return multiplier === 1 ? "round1" : "round2";
}

/** The three lines of one reveal step. */
export function revealKeys(step: StepLike): StepKeys {
  if (step.isTruth) {
    return {
      show: "truthIntro",
      verdict: "truthReveal",
      author: step.pickers.length ? "foundTruth" : "nobodyFound",
    };
  }
  return {
    show: "lieShown",
    verdict: "itsALie",
    author: step.house ? "houseLie" : "liarReveal",
  };
}
