import { createCondition, Reach } from "@priemskiyyy/reach";
import type { ObservableValue } from "@priemskiyyy/reach";
import {
  createMockEndpoint,
  createMockNetwork,
  createTestClock,
  observed,
} from "@priemskiyyy/reach/mock";
import type { ObservationInput } from "@priemskiyyy/reach/mock";
import { cleanup, render } from "@testing-library/svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, expect, test } from "vitest";
import ReachProvider from "../context/ReachProvider.svelte";
import type { ReadableValue } from "../types/ReadableValue.js";
import { useCondition } from "./useCondition.js";
import { useNetwork } from "./useNetwork.js";
import View from "./View.fixture.svelte";

afterEach(cleanup);

const CONNECTED: ObservationInput = {
  connection: { status: observed("connected", "native-path") },
};

const create = (scope?: ObservableValue<string | null>) => {
  const mock = createMockNetwork({ initial: CONNECTED });
  const probe = createMockEndpoint({ staleAfter: 30_000 });

  const network = new Reach({
    adapter: mock.adapter,
    clock: createTestClock({ now: 1_000 }),
    endpoints: {
      api: { ...probe.definition, ...(scope === undefined ? {} : { scope }) },
    },
  });

  return { network };
};

const read = <TValue>(utility: () => ReadableValue<TValue>) => {
  const results: ReadableValue<TValue>[] = [];

  render(View, {
    read: () => {
      results.push(utility());
    },
  });
  flushSync();

  const [value] = results;

  if (value === undefined) {
    throw new Error("The utility was not read.");
  }

  return value;
};

test("T148 a starting provider keeps its lease when state the scope reads changes", () => {
  let account = $state<string | null>("ada");

  // A scope over the application's own state.
  const scope: ObservableValue<string | null> = {
    get: () => account,
    subscribe: (listener) =>
      $effect.root(() => {
        let first = true;

        $effect(() => {
          scope.get();

          if (first) {
            first = false;

            return;
          }

          listener();
        });
      }),
  };

  const { network } = create(scope);

  const component = mount(ReachProvider, {
    target: document.body,
    props: { network, start: true },
  });

  flushSync();

  const { session } = network.diagnostics.get();

  expect(session).not.toBeNull();
  account = "grace";
  flushSync();
  expect(network.diagnostics.get().leases).toBe(1);
  expect(network.diagnostics.get().session).toBe(session);
  unmount(component);
});

test("a selector that reads state follows it", () => {
  let field = $state<"status" | "type">("status");
  const { network } = create();

  network.start();

  const value = read(() =>
    useNetwork(network, (state) => `${field}:${state.connection[field]}`),
  );

  expect(value.current).toBe("status:connected");
  field = "type";
  flushSync();
  expect(value.current).toBe("type:unknown");
});

test("a condition whose source changes because of the subscription is read after it", () => {
  let current = false;
  const listeners = new Set<() => void>();

  const condition = createCondition({
    sources: {
      source: {
        get: () => current,
        subscribe: (listener: () => void) => {
          listeners.add(listener);
          current = true;

          return () => listeners.delete(listener);
        },
      },
    },
    evaluate: ({ source: allowed }) => (allowed ? "met" : "unmet"),
  });

  const value = read(() => useCondition(condition, (state) => state.status));

  expect(condition.get().status).toBe("met");
  expect(value.current).toBe("met");
});

test("a component's own effect reads the real state", () => {
  const { network } = create();
  const seen: string[] = [];

  network.start();
  read(() => {
    const status = useNetwork(network, (state) => state.connection.status);

    $effect(() => {
      seen.push(status.current);
    });

    return status;
  });

  expect(seen).toEqual(["connected"]);
});

test("T055 a selection is made once for the same state, however often it is read", () => {
  const { network } = create();
  let selections = 0;

  network.start();

  const value = read(() =>
    useNetwork(network, ({ connection }) => {
      selections += 1;

      return [connection.status];
    }),
  );

  expect(value.current).toBe(value.current);
  expect(selections).toBe(1);
});
