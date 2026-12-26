import type { Completion } from "src/types/internal/Completion";
import type { ReachClock } from "src/types/ReachClock";
import { CLOCK_SKEW_TOLERANCE } from "src/utils/constants/defaults";

/**
 * Whether a result completed at `completion` is past `staleAfter` on either
 * clock. Clocks that disagree mean a sleep or a correction happened, and
 * that ends the result instead of extending it.
 */
export const isExpired = (
  completion: Completion,
  staleAfter: number,
  clock: ReachClock,
) => {
  const monotonic = clock.monotonic();
  const wall = clock.now();

  // Added as the timer of the expiry adds it: a difference can round to just below `staleAfter` when that timer fires.
  if (monotonic >= completion.monotonic + staleAfter) {
    return true;
  }

  if (wall >= completion.wall + staleAfter) {
    return true;
  }

  const monotonicElapsed = monotonic - completion.monotonic;
  const wallElapsed = wall - completion.wall;

  return Math.abs(wallElapsed - monotonicElapsed) > CLOCK_SKEW_TOLERANCE;
};
