import { ValueStore } from "src/utils/internal/observable/ValueStore";
import { expect, test, vi } from "vitest";

test("setting installs without notifying and answers whether the value changed", () => {
  const store = new ValueStore(1);
  const listener = vi.fn();

  store.subscribe(listener);

  expect(store.set(1)).toBe(false);
  expect(store.set(2)).toBe(true);
  expect(store.get()).toBe(2);
  expect(listener).not.toHaveBeenCalled();

  store.notify();
  expect(listener).toHaveBeenCalledTimes(1);
});

test("an update notifies only a change", () => {
  const store = new ValueStore("a");
  const listener = vi.fn();

  store.subscribe(listener);
  store.update("a");
  store.update("b");

  expect(listener).toHaveBeenCalledTimes(1);
});

test("T002 subscribing never calls back at once and the readable keeps its identity", () => {
  const store = new ValueStore({ value: 1 });
  const listener = vi.fn();
  const { observable } = store;

  observable.subscribe(listener);

  expect(listener).not.toHaveBeenCalled();
  expect(store.observable).toBe(observable);
  expect(observable.get()).toBe(observable.get());
  expect(Object.isFrozen(observable)).toBe(true);
});

test("a closed store keeps its value, stops notifying and refuses listeners", () => {
  const store = new ValueStore(1);
  const listener = vi.fn();

  store.subscribe(listener);
  store.close();
  store.update(2);

  const unsubscribe = store.subscribe(listener);

  store.update(3);
  unsubscribe();

  expect(store.get()).toBe(3);
  expect(listener).not.toHaveBeenCalled();
});

type Act = "nothing" | "changes" | "closes";

const ACTS: Act[] = ["nothing", "changes", "closes"];

const ORDERS = ACTS.flatMap((first) =>
  ACTS.flatMap((second) => ACTS.map((third) => [first, second, third])),
);

test.each(ORDERS)(
  "T053 T054 every listener hears the last value, and once, when the first %s, the second %s and the third %s inside of the pass",
  (...acts) => {
    const store = new ValueStore(0);
    const heard: number[][] = acts.map(() => []);
    let next = 1;

    for (const [at, act] of acts.entries()) {
      let isDone = false;

      store.subscribe(() => {
        heard[at]?.push(store.get());

        if (isDone) {
          return;
        }

        isDone = true;

        if (act === "changes") {
          next += 1;
          store.update(next);
        }

        if (act === "closes") {
          store.close();
        }
      });
    }

    store.update(next);

    for (const values of heard) {
      expect(values.at(-1)).toBe(store.get());
      expect(new Set(values).size).toBe(values.length);
    }
  },
);
