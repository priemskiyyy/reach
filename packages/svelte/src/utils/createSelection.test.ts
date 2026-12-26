import { expect, test } from "vitest";
import { createSelection } from "./createSelection.js";

test("an equal selection keeps the last reference, and a different one replaces it", () => {
  let value = { count: 1, label: "a" };

  const read = createSelection(
    () => value,
    ({ count }) => ({ count }),
    (previous, next) => previous.count === next.count,
  );

  const first = read();

  value = { count: 1, label: "b" };
  expect(read()).toBe(first);

  value = { count: 2, label: "b" };
  expect(read()).toEqual({ count: 2 });
  expect(read()).not.toBe(first);
});
