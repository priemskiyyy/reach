import { createCondition, Reach } from "@priemskiyyy/reach";
import type { ObservableValue } from "@priemskiyyy/reach";
import {
  createMockEndpoint,
  createMockNetwork,
  createTestClock,
  observed,
} from "@priemskiyyy/reach/mock";
import type { ObservationInput } from "@priemskiyyy/reach/mock";
import { useCondition } from "src/composables/useCondition";
import { useNetwork } from "src/composables/useNetwork";
import { ReachProvider } from "src/context/ReachProvider";
import { expect, test } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  onMounted,
  ref,
  watch,
} from "vue";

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

const mount = <TValue>(setup: () => TValue) => {
  const results: TValue[] = [];

  const app = createApp(
    defineComponent(() => {
      results.push(setup());

      return () => null;
    }),
  );

  app.mount(document.createElement("div"));

  const [value] = results;

  if (value === undefined) {
    throw new Error("The setup did not run.");
  }

  return { value, unmount: () => app.unmount() };
};

test("a selector that reads a ref follows it", () => {
  const { network } = create();
  const field = ref<"status" | "type">("status");

  network.start();

  const { value, unmount } = mount(() =>
    useNetwork(
      network,
      (state) => `${field.value}:${state.connection[field.value]}`,
    ),
  );

  expect(value.value).toBe("status:connected");
  field.value = "type";
  expect(value.value).toBe("type:unknown");
  unmount();
});

test("a condition whose source changes because of the subscription is read after it", () => {
  let current = false;
  const listeners = new Set<() => void>();

  const source: ObservableValue<boolean> = {
    get: () => current,
    subscribe: (listener) => {
      listeners.add(listener);
      current = true;

      return () => listeners.delete(listener);
    },
  };

  const condition = createCondition({
    sources: { source },
    evaluate: ({ source: allowed }) => (allowed ? "met" : "unmet"),
  });

  const { value, unmount } = mount(() =>
    useCondition(condition, (state) => state.status),
  );

  expect(condition.get().status).toBe("met");
  expect(value.value).toBe("met");
  unmount();
});

test("a component's own mount hook reads the real state", () => {
  const { network } = create();
  const seen: string[] = [];

  network.start();

  const { unmount } = mount(() => {
    const status = useNetwork(network, (state) => state.connection.status);

    onMounted(() => seen.push(status.value));

    return status;
  });

  expect(seen).toEqual(["connected"]);
  unmount();
});

test("T148 a starting provider keeps its lease when a ref the scope reads changes, or start recomputes", async () => {
  const account = ref<string | null>("ada");
  const uploads = ref(1);

  const { network } = create({
    get: () => account.value,
    subscribe: (listener) =>
      watch(account, () => listener(), { flush: "sync" }),
  });

  const app = createApp(() =>
    h(ReachProvider, { network, start: uploads.value > 0 }),
  );

  app.mount(document.createElement("div"));

  const { session } = network.diagnostics.get();

  account.value = "grace";
  uploads.value = 2;
  await nextTick();
  expect(network.diagnostics.get().leases).toBe(1);
  expect(network.diagnostics.get().session).toBe(session);
  app.unmount();
});
