/** Somebody who waits for a promise of Reach. */
export type Caller = {
  kind: "ready" | "check" | "refresh";
  controller: AbortController;
  /** How often it settled. A promise cannot say more than once, so this is 0 or 1. */
  settled: number;
};
