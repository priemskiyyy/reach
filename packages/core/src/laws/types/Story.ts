import type { Act } from "src/laws/types/Act";

/** What happens one after the other, and what one callback does while it runs. */
export type Story = {
  /** Whether the source opens at once, or waits for the act that opens it. */
  open: "sync" | "held";
  acts: Act[];
  /** The callback with this number does this, counted over all callbacks of the story. */
  inside: { at: number; act: Act } | null;
};
