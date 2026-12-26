import type { NetworkFacts } from "src/types/internal/NetworkFacts";
import type { NetworkCapabilities } from "src/types/NetworkCapabilities";
import { UNSUPPORTED_EVIDENCE } from "src/utils/constants/network";
import { mapEvidence } from "src/utils/internal/evidence/mapEvidence";

/** Facts after the source failed: every fact it can observe is an error, which is never offline. */
export const getFailedFacts = (
  facts: NetworkFacts,
  reason: string,
  capabilities: NetworkCapabilities,
) =>
  mapEvidence(facts, (evidence, field) => {
    if (evidence.status === "unsupported") {
      return evidence;
    }

    // A source that failed before its first report has not said so yet, but it has declared it.
    if (capabilities[field].support === "unsupported") {
      return UNSUPPORTED_EVIDENCE;
    }

    return Object.freeze({
      status: "error",
      basis: evidence.basis,
      receivedAt: evidence.receivedAt,
      reason,
    });
  });
