import { createMockEndpoint } from "src/mock/createMockEndpoint";
import { createMockNetwork } from "src/mock/createMockNetwork";
import { createTestClock } from "src/mock/createTestClock";
import type { EndpointDefinition } from "src/types/EndpointDefinition";
import type { MonitorTrigger } from "src/types/MonitorTrigger";
import type { ReachDiagnosticEvent } from "src/types/ReachDiagnosticEvent";
import { ValueStore } from "src/utils/internal/observable/ValueStore";
import { Reach } from "src/utils/Reach";
import { CONNECTED_WIFI, settle } from "src/utils/Reach.fixture";
import { expect, test, vi } from "vitest";

const createScopedReach = (initial: string | null, on?: MonitorTrigger[]) => {
  const scope = new ValueStore<string | null>(initial);

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: scope.observable,
    ...(on === undefined ? {} : { monitoring: { on } }),
  });

  const clock = createTestClock();

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  return { reach, probe, scope, clock, api: reach.endpoint("api") };
};

test("T125 an unscoped endpoint checks with no scope", async () => {
  const probe = createMockEndpoint({ staleAfter: 1_000 });

  const reach = new Reach({
    adapter: createMockNetwork().adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  reach.start();
  reach.endpoint("api").check();

  expect(probe.calls[0]?.context.scope).toBeNull();
  expect(reach.endpoint("api").state.get().scope).toBe("unscoped");
});

test("the check runs for the scope key it captured", () => {
  const { reach, probe, api } = createScopedReach("account-a");

  reach.start();
  api.check();

  expect(probe.calls[0]?.context.scope).toBe("account-a");
});

test("T126 without a scope key a check is refused and the endpoint is unknown", async () => {
  const { reach, probe, api } = createScopedReach(null);

  reach.start();

  await expect(api.check()).rejects.toMatchObject({
    code: "SCOPE_UNAVAILABLE",
  });
  expect(probe.calls).toHaveLength(0);
  expect(api.state.get().scope).toBe("unavailable");
  expect(api.available.get().reasons).toEqual([
    { code: "scope-unavailable", field: null, endpoint: "api" },
  ]);
});

test("T126 monitoring skips while there is no scope key", () => {
  const { reach, probe, api } = createScopedReach(null);

  reach.start();
  api.monitor();

  expect(probe.calls).toHaveLength(0);
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(1);
});

test("T127 T131 switching accounts ends the old account's check and clears its history", async () => {
  const { reach, probe, scope, api } = createScopedReach("account-a");

  reach.start();

  const first = api.check();

  probe.pass();
  await first;

  const pending = api.check();

  scope.update("account-b");

  await expect(pending).rejects.toMatchObject({ code: "SUPERSEDED" });
  expect(api.state.get()).toEqual({
    status: "unknown",
    freshness: "never",
    checking: false,
    scope: "available",
    lastObservation: null,
    lastAttempt: null,
    error: null,
  });

  probe.calls[1]?.resolve({ verdict: "pass", response: "received" });
  await settle();

  expect(api.state.get().freshness).toBe("never");
});

test("T129 a new token inside the same account is not observed until the application invalidates or changes the key", async () => {
  const { reach, probe, scope, api } = createScopedReach("account-a");

  reach.start();

  const first = api.check();

  probe.pass();
  await first;

  // The application refreshed the account's token, which Reach cannot see.
  expect(api.state.get().status).toBe("available");

  api.invalidate();
  expect(api.state.get()).toMatchObject({
    status: "unknown",
    freshness: "stale",
  });

  // A key with an epoch in it is a new scope, and the old account's history goes with it.
  scope.update("account-a#2");
  expect(api.state.get()).toMatchObject({
    status: "unknown",
    freshness: "never",
    lastObservation: null,
  });
});

test("T128 T130 losing the scope during a check makes it obsolete at once", () => {
  const { reach, probe, scope, api } = createScopedReach("account-a");

  reach.start();
  api.check().catch(() => {});

  const context = probe.calls[0]?.context;

  scope.update(null);

  expect(context?.signal.aborted).toBe(true);
});

test("T132 returning to an earlier account never restores its old pass", async () => {
  const { reach, probe, scope, api } = createScopedReach("account-a");

  reach.start();

  const first = api.check();

  probe.pass();
  await first;
  scope.update("account-b");
  scope.update("account-a");

  expect(api.state.get().freshness).toBe("never");
});

test("an idle endpoint never shows another scope's history", async () => {
  const { reach, probe, scope, api } = createScopedReach("account-a");
  const lease = reach.start();
  const first = api.check();

  probe.pass();
  await first;
  lease.release();
  scope.update("account-b");

  expect(api.state.get().lastObservation).toBeNull();
});

test("T133 a scope change checks only when the policy asks for it", async () => {
  const without = createScopedReach("account-a");

  without.reach.start();
  without.api.monitor();
  without.probe.pass();
  await settle();
  without.scope.update("account-b");
  without.clock.advance(60_000);

  expect(without.probe.calls).toHaveLength(1);

  const withTrigger = createScopedReach("account-a", ["start", "scope-change"]);

  withTrigger.reach.start();
  withTrigger.api.monitor();
  withTrigger.probe.pass();
  await settle();
  withTrigger.scope.update("account-b");

  // Automatic starts keep their minimum interval, whatever triggers them.
  expect(withTrigger.probe.calls).toHaveLength(1);

  withTrigger.clock.advance(1_000);
  expect(withTrigger.probe.calls).toHaveLength(2);
  expect(withTrigger.probe.calls[1]?.context.scope).toBe("account-b");
});

test("a throwing scope makes the endpoint ineligible, never another account's", async () => {
  const failing = {
    get: (): string | null => {
      throw new Error("session store broke");
    },
    subscribe: () => () => {},
  };

  const probe = createMockEndpoint({ staleAfter: 1_000, scope: failing });

  const reach = new Reach({
    adapter: createMockNetwork().adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  reach.start();

  await expect(reach.endpoint("api").check()).rejects.toMatchObject({
    code: "SCOPE_UNAVAILABLE",
  });
  expect(reach.endpoint("api").state.get()).toMatchObject({
    scope: "unavailable",
    error: { code: "SCOPE_UNAVAILABLE" },
  });
  expect(probe.calls).toHaveLength(0);
});

test("T134 diagnostic events never carry a scope key", async () => {
  const { reach, probe, scope, api } = createScopedReach("secret-account");
  const events: ReachDiagnosticEvent[] = [];
  const listener = vi.fn((event: ReachDiagnosticEvent) => events.push(event));

  reach.diagnostics.events.subscribe(listener);
  reach.start();

  const checking = api.check();

  probe.fail("unauthorized");
  await checking;
  scope.update("another-secret");

  expect(events.length).toBeGreaterThan(0);
  expect(JSON.stringify(events)).not.toContain("secret");
  expect(JSON.stringify(reach.diagnostics.get())).not.toContain("secret");
});

test("a scope change never runs two checks at once for one endpoint", async () => {
  const scope = new ValueStore<string | null>("account-a");

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: scope.observable,
  });

  const clock = createTestClock();

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");

  // Subscribed before the Reach, so it hears the new key first and starts monitoring.
  scope.observable.subscribe(() => {
    if (scope.get() === "account-b") {
      api.monitor();
    }
  });

  let asked = false;

  // Asks once when the endpoint has nothing for the new key.
  api.state.subscribe(() => {
    const state = api.state.get();

    if (asked || state.freshness !== "never" || state.checking) {
      return;
    }

    if (scope.get() !== "account-b") {
      return;
    }

    asked = true;
    api.check().catch(() => {});
  });

  reach.start();

  const first = api.check();

  probe.pass();
  await first;
  clock.advance(5_000);

  scope.update("account-b");

  expect(reach.diagnostics.get().checks.outstanding).toBe(1);
  expect(probe.calls).toHaveLength(2);
});

test("a check whose new key stops the runtime never starts", async () => {
  const key = { current: "account-a" };

  // A scope read on demand, whose store never notifies.
  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: { get: () => key.current, subscribe: () => () => {} },
  });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");
  const lease = reach.start();
  const first = api.check();

  probe.pass();
  await first;

  // Forgetting the old key's result is the first thing the new key does.
  api.state.subscribe(() => {
    if (api.state.get().freshness !== "never") {
      return;
    }

    lease.release();
  });

  key.current = "account-b";

  await expect(api.check()).rejects.toMatchObject({ code: "NOT_STARTED" });
  expect(probe.calls).toHaveLength(1);
  expect(reach.diagnostics.get().checks.outstanding).toBe(0);
});

test("a monitored start whose new key stopped the runtime never starts", async () => {
  const key = { current: "account-a" };

  // A scope read on demand, whose store never notifies.
  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: { get: () => key.current, subscribe: () => () => {} },
  });

  const clock = createTestClock();

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");
  const lease = reach.start();
  const first = api.check();

  probe.pass();
  await first;
  clock.advance(5_000);

  api.state.subscribe(() => {
    if (api.state.get().freshness !== "never") {
      return;
    }

    lease.release();
  });

  key.current = "account-b";
  api.monitor();

  expect(probe.calls).toHaveLength(1);
  expect(reach.diagnostics.get().checks.outstanding).toBe(0);
});

test("a check is never sent for a key a listener already replaced", async () => {
  const scope = new ValueStore<string | null>("account-a");

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: scope.observable,
  });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");
  const checks: Promise<unknown>[] = [];

  // Subscribed before the Reach, so it asks for the new key first.
  scope.observable.subscribe(() => {
    if (scope.get() === "account-b") {
      checks.push(api.check());
    }
  });

  reach.start();

  const first = api.check();

  probe.pass();
  await first;

  api.state.subscribe(() => {
    if (api.state.get().freshness !== "never") {
      return;
    }

    if (scope.get() === "account-b") {
      scope.update("account-c");
    }
  });

  scope.update("account-b");

  await expect(checks[0]).rejects.toMatchObject({ code: "SUPERSEDED" });
  expect(probe.calls).toHaveLength(1);
});

test("T130 a result for the old key is never accepted, also from a scope that tells nobody", async () => {
  let key = "ada";

  // Reach rethrows the subscribe failure asynchronously, which is not this test's subject.
  const rethrown = vi
    .spyOn(globalThis, "queueMicrotask")
    .mockImplementation(() => {});

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    // The runtime supports this source: it reports the failure and reads the key itself.
    scope: {
      get: () => key,
      subscribe: () => {
        throw new Error("no notifications");
      },
    },
  });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  reach.start();

  const checking = reach.endpoint("api").check();

  key = "bob";
  probe.pass();

  try {
    await expect(checking).rejects.toMatchObject({ code: "SUPERSEDED" });
  } finally {
    rethrown.mockRestore();
  }
});

test("T133 a new key is checked although a listener that heard it first gave its own check up", async () => {
  const account = new ValueStore<string | null>("ada");

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: account.observable,
    monitoring: { on: ["scope-change"] },
  });

  const clock = createTestClock();

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");
  const screen = new AbortController();
  const given: Promise<unknown>[] = [];

  // Subscribed before the runtime starts, so it hears a new key before the registry does.
  api.state.subscribe(() => {
    if (account.get() === "bob" && !screen.signal.aborted) {
      given.push(api.check({ signal: screen.signal }));
    }
  });
  reach.start();
  api.monitor();

  // Ada's result, so that the new key changes the state at once.
  const first = api.check();

  probe.pass();
  await first;
  clock.advance(2_000);

  account.update("bob");
  screen.abort();
  await expect(Promise.all(given)).rejects.toMatchObject({ code: "ABORTED" });
  clock.advance(10_000);
  await settle();

  expect(api.state.get().lastAttempt?.status).not.toBe("aborted");
});

test("T130 T133 a scope that tells its new key late still triggers one check for it", async () => {
  let key = "ada";

  let tell = () => {};

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    monitoring: { on: ["scope-change"] },
    scope: {
      get: () => key,
      subscribe: (listener) => {
        tell = listener;

        return () => {};
      },
    },
  });

  const clock = createTestClock();

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");

  reach.start();
  api.monitor();

  const checking = api.check();

  key = "bob";
  probe.pass();
  await expect(checking).rejects.toMatchObject({ code: "SUPERSEDED" });

  tell();
  clock.advance(1_000);
  probe.pass();
  await settle();
  clock.advance(10_000);

  // The same key again is nothing new, and an earlier one is.
  tell();
  key = "ada";
  tell();

  expect(probe.calls.map(({ context }) => context.scope)).toEqual([
    "ada",
    "bob",
    "ada",
  ]);
});

test("T110 a scope cleanup that starts again keeps the start check of its new session", async () => {
  let restart = () => {};

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: { get: () => "ada", subscribe: () => () => restart() },
    monitoring: { interval: 5_000, allowWithoutActivity: true },
  });

  const clock = createTestClock();

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");

  api.monitor();

  const lease = reach.start();

  probe.pass();
  await settle();
  clock.advance(2_000);

  restart = () => {
    restart = () => {};

    reach.start();
  };

  lease.release();

  expect(reach.status.get().state).toBe("running");
  expect(probe.calls).toHaveLength(2);
  expect(api.state.get().lastAttempt?.status).toBe("running");
});

test("T160 a source that ends everything while it is subscribed keeps no listener", () => {
  const listeners = new Set<() => void>();

  const endpoint: EndpointDefinition = {
    check: () => ({ verdict: "pass", response: "received" }),
    staleAfter: 30_000,
    scope: {
      get: () => "ada",
      subscribe: (listener) => {
        listeners.add(listener);
        reach.dispose();

        return () => listeners.delete(listener);
      },
    },
  };

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock(),
    endpoints: { first: endpoint, second: endpoint },
  });

  reach.start();

  expect(listeners.size).toBe(0);
});

test("T128 signing out offers monitoring nothing to check", async () => {
  const account = new ValueStore<string | null>("ada");

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: account.observable,
    monitoring: { on: ["scope-change"] },
  });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  reach.start();
  reach.endpoint("api").monitor();
  account.update(null);

  expect(probe.calls).toHaveLength(0);
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(0);
});

test("T130 a check is never sent for a key that a listener of its start replaced, also from a scope that tells nobody", () => {
  const { reach, probe, scope, api } = createScopedReach("ada");

  reach.start();
  reach.diagnostics.events.subscribe(({ type }) => {
    if (type === "check-started") {
      scope.set("bob");
    }
  });
  api.check().catch(() => {});

  expect(probe.calls).toHaveLength(0);
  expect(api.state.get().checking).toBe(false);
  expect(reach.diagnostics.get().checks).toEqual({
    outstanding: 0,
    detached: 0,
  });
});

test("an interval goes on after a check whose key a listener changed before it was sent", async () => {
  const account = new ValueStore<string | null>("ada");
  const clock = createTestClock();

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    scope: account.observable,
    monitoring: {
      on: ["start"],
      interval: 5_000,
      allowWithoutActivity: true,
    },
  });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  const api = reach.endpoint("api");

  api.monitor();
  reach.start();
  probe.pass();
  await settle();

  api.state.subscribe(() => {
    if (api.state.get().scope === "unavailable") {
      account.update("a guest");
    }
  });
  account.set(null);
  clock.advance(5_000);

  expect(probe.calls).toHaveLength(1);

  clock.advance(5_000);

  expect(probe.calls.map(({ context }) => context.scope)).toEqual([
    "ada",
    "a guest",
  ]);
});
