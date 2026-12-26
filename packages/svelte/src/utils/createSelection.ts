/**
 * A snapshot getter over a selection: a selection equal to the last one keeps
 * the last one's reference, so Svelte sees no change.
 */
export const createSelection = <TValue, TSelected>(
  read: () => TValue,
  selector: (value: TValue) => TSelected,
  isEqual: (previous: TSelected, next: TSelected) => boolean,
) => {
  let last: { selected: TSelected } | null = null;

  return (): TSelected => {
    // Selected on each run: the caller caches it, and runs it again when anything that the selector reads has changed.
    const selected = selector(read());

    if (last !== null && isEqual(last.selected, selected)) {
      return last.selected;
    }

    last = { selected };

    return selected;
  };
};
