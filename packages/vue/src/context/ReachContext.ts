import type { ReachNetwork } from "src/types/ReachNetwork";
import type { ComputedRef, InjectionKey } from "vue";

export const REACH_CONTEXT: InjectionKey<ComputedRef<ReachNetwork>> =
  Symbol("reach");
