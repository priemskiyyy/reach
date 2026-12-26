import {
  createComponent,
  createEffect,
  createMemo,
  onCleanup,
  untrack,
} from "solid-js";
import { ReachContext } from "src/context/ReachContext";
import type { ReachProviderProps } from "src/types/ReachProviderProps";

/**
 * Publishes one Reach to the tree below. With `start`, it holds a runtime
 * lease while mounted and releases only that lease on cleanup; it never
 * disposes the Reach, and it starts no endpoint monitor.
 *
 * @example
 * ```tsx
 * const network = new Reach({ adapter: browser() });
 *
 * <ReachProvider network={network} start>
 *   <Application />
 * </ReachProvider>
 * ```
 */
export const ReachProvider = (props: ReachProviderProps) => {
  // Memos, so a prop that is computed again to the same value keeps the lease.
  const network = createMemo(() => props.network);
  const isStarting = createMemo(() => props.start === true);

  // Effects never run on the server, so only a mounted provider holds a lease.
  createEffect(() => {
    if (!isStarting()) {
      return;
    }

    const reach = network();

    // Starting reads the application's scope and activity, whose signals are not what the lease depends on.
    onCleanup(untrack(() => reach.start()).release);
  });

  return createComponent(ReachContext.Provider, {
    value: network,
    get children() {
      return props.children;
    },
  });
};
