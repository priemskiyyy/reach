import type { Condition } from "src/types/Condition";
import type { ConditionState } from "src/types/ConditionState";
import type { ObservableValue } from "src/types/ObservableValue";
import { EVALUATION_ERROR_CONDITION_STATE } from "src/utils/constants/conditions";
import { isSameConditionState } from "src/utils/internal/conditions/isSameConditionState";
import { DerivedValue } from "src/utils/internal/observable/DerivedValue";
import { Listeners } from "src/utils/internal/observable/Listeners";
import { isolate } from "src/utils/internal/reporting/isolate";
import { reportUnhandledError } from "src/utils/internal/reporting/reportUnhandledError";
import { ReachError } from "src/utils/ReachError";

type DeriveConditionOptions = {
  /** Receives each evaluation failure once, until an evaluation succeeds again. */
  report?: (error: ReachError) => void;
  listeners?: Listeners;
};

/** A condition over its sources whose evaluation failure answers unknown instead of throwing into a read. */
export const deriveCondition = (
  sources: ObservableValue<unknown>[],
  evaluate: () => ConditionState,
  {
    report = reportUnhandledError,
    listeners = new Listeners(),
  }: DeriveConditionOptions = {},
): Condition => {
  // A throwing source is read again on every read; it is reported once, not on each.
  let failing = false;
  let untold: ReachError | null = null;

  return new DerivedValue({
    sources,
    compute: () => {
      try {
        const state = evaluate();

        failing = false;

        return state;
      } catch (error) {
        if (failing) {
          return EVALUATION_ERROR_CONDITION_STATE;
        }

        failing = true;

        untold = new ReachError({
          code: "EVALUATION_ERROR",
          message: "A condition's evaluator or one of its sources threw.",
          cause: error,
        });

        return EVALUATION_ERROR_CONDITION_STATE;
      }
    },
    isEqual: isSameConditionState,
    tell: () => {
      const failure = untold;

      if (failure === null) {
        return false;
      }

      untold = null;
      isolate(() => report(failure), reportUnhandledError);

      return true;
    },
    listeners,
  }).observable;
};
