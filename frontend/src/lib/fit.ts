/** How much to shrink content of height `needed` to fit in `available` (never grows it). */
export function fitScale(available: number, needed: number): number {
  if (available <= 0 || needed <= 0) return 1;
  return Math.min(1, available / needed);
}
