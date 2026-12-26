import { createCondition, Reach } from "@priemskiyyy/reach";
import type { ObservableValue } from "@priemskiyyy/reach";
import {
  createMockEndpoint,
  createMockNetwork,
  createTestClock,
  observed,
} from "@priemskiyyy/reach/mock";
import type { ObservationInput } from "@priemskiyyy/reach/mock";
import {
  createComponent,
  createEffect,
  createRoot,
  createSignal,
  on,
  onMount,
} from "solid-js";
import { ReachProvider } from "src/context/ReachProvider";
import { useCondition } from "src/primitives/useCondition";
import { useNetwork } from "src/primitives/useNetwork";
import { expect, test } from "vitest";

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

test("T148 a starting provider keeps its lease when a signal the scope reads changes", () => {
  const [account, setAccount] = createSignal<string | null>("ada");

  // A scope over the application's own signal.
  const scope: ObservableValue<string | null> = {
    get: account,
    subscribe: (listener) =>
      createRoot((dispose) => {
        createEffect(on(account, listener, { defer: true }));

        return dispose;
      }),
  };

  const { network } = create(scope);

  const dispose = createRoot((disposeRoot) => {
    createComponent(ReachProvider, { network, start: true });

    return disposeRoot;
  });

  const { session } = network.diagnostics.get();

  setAccount("grace");
  expect(network.diagnostics.get().leases).toBe(1);
  expect(network.diagnostics.get().session).toBe(session);
  dispose();
});

test("T148 a starting provider keeps its lease when start recomputes to the same value", () => {
  const [uploads, setUploads] = createSignal(1);
  const { network } = create();

  const dispose = createRoot((disposeRoot) => {
    // What `<ReachProvider network={network} start={uploads() > 0}>` compiles to.
    createComponent(ReachProvider, {
      network,
      get start() {
        return uploads() > 0;
      },
    });

    return disposeRoot;
  });

  const { session } = network.diagnostics.get();

  setUploads(2);
  expect(network.diagnostics.get().session).toBe(session);
  dispose();
});

test("a condition whose source changes because of the subscription is read after it", () => {
  let value = false;
  const listeners = new Set<() => void>();

  const source: ObservableValue<boolean> = {
    get: () => value,
    subscribe: (listener) => {
      listeners.add(listener);
      // The source catches up once somebody listens.
      value = true;

      return () => listeners.delete(listener);
    },
  };

  const condition = createCondition({
    sources: { source },
    evaluate: ({ source: allowed }) => (allowed ? "met" : "unmet"),
  });

  const { status, dispose } = createRoot((disposeRoot) => ({
    status: useCondition(condition, (state) => state.status),
    dispose: disposeRoot,
  }));

  expect(condition.get().status).toBe("met");
  expect(status()).toBe("met");
  dispose();
});

test("a component's own mount hook reads the real state", () => {
  const { network } = create();

  network.start();

  const seen: string[] = [];

  const dispose = createRoot((disposeRoot) => {
    const status = useNetwork(network, (state) => state.connection.status);

    onMount(() => {
      seen.push(status());
    });

    return disposeRoot;
  });

  expect(seen).toEqual(["connected"]);
  dispose();
});

test("a selector that reads a signal follows it", () => {
  const [field, setField] = createSignal<"status" | "type">("status");
  const { network } = create();

  network.start();

  const { value, dispose } = createRoot((disposeRoot) => ({
    value: useNetwork(
      network,
      (state) => `${field()}:${state.connection[field()]}`,
    ),
    dispose: disposeRoot,
  }));

  expect(value()).toBe("status:connected");
  setField("type");
  expect(value()).toBe("type:unknown");
  dispose();
});
