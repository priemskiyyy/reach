import { createMockEndpoint } from "src/mock/createMockEndpoint";
import { createMockNetwork } from "src/mock/createMockNetwork";
import { createObservation } from "src/mock/createObservation";
import { createTestClock } from "src/mock/createTestClock";
import { observed } from "src/mock/observed";
import type { ObservationInput } from "src/mock/types/ObservationInput";
import { MOCK_CAPABILITIES } from "src/mock/utils/constants/capabilities";
import type { Activity } from "src/types/Activity";
import type { ProbeContext } from "src/types/ProbeContext";
import type { ProbeResult } from "src/types/ProbeResult";
import { assertUnreachable } from "src/utils/internal/common/assertUnreachable";
import { ValueStore } from "src/utils/internal/observable/ValueStore";
import { Reach } from "src/utils/Reach";
import {
  CONNECTED_CELLULAR,
  CONNECTED_WIFI,
  createEndpointReach,
  settle,
} from "src/utils/Reach.fixture";
import { ReachError } from "src/utils/ReachError";
import { expect, onTestFinished, test, vi } from "vitest";

test("T109 a monitor while idle is dormant demand: nothing opens and nothing is checked", () => {
  const { reach, mock, probe, api } = createEndpointReach();

  api.monitor();

  expect(mock.stats().opens).toBe(0);
  expect(probe.calls).toHaveLength(0);
  expect(reach.diagnostics.get().endpoints).toEqual([
    {
      name: "api",
      monitors: 1,
      waiters: 0,
      status: "unknown",
      checking: false,
    },
  ]);
});

test("T110 starting with two monitors checks once", () => {
  const { reach, probe, api } = createEndpointReach();

  api.monitor();
  api.monitor();
  reach.start();

  expect(probe.calls).toHaveLength(1);
});

test("T111 another monitor on a monitored endpoint starts nothing new", async () => {
  const { reach, probe, api, clock } = createEndpointReach();

  reach.start();
  api.monitor();
  probe.pass();
  await settle();
  clock.advance(5_000);
  api.monitor();

  expect(probe.calls).toHaveLength(1);
});

test("T112 a burst of network changes becomes one check after the minimum interval", async () => {
  const { reach, mock, probe, api, clock } = createEndpointReach();

  reach.start();
  api.monitor();
  probe.pass();
  await settle();

  for (const input of [
    CONNECTED_CELLULAR,
    CONNECTED_WIFI,
    CONNECTED_CELLULAR,
  ]) {
    clock.advance(100);
    mock.emit(input);
  }

  expect(probe.calls).toHaveLength(1);

  clock.advance(700);
  expect(probe.calls).toHaveLength(2);

  clock.advance(10_000);
  expect(probe.calls).toHaveLength(2);
});

test("T112 triggers inside the minimum interval wait as one start, even for a check that answers at once", () => {
  const mock = createMockNetwork({ initial: CONNECTED_WIFI });
  const clock = createTestClock();

  let calls = 0;

  const reach = new Reach({
    adapter: mock.adapter,
    clock,
    endpoints: {
      api: {
        staleAfter: 30_000,
        check: () => {
          calls += 1;

          return { verdict: "pass", response: "received" };
        },
      },
    },
  });

  reach.start();
  reach.endpoint("api").monitor();

  for (const input of [
    CONNECTED_CELLULAR,
    CONNECTED_WIFI,
    CONNECTED_CELLULAR,
  ]) {
    clock.advance(100);
    mock.emit(input);
  }

  clock.advance(700);

  expect(calls).toBe(2);
});

test("a network change during a monitored check joins it", () => {
  const { reach, mock, probe, api, clock } = createEndpointReach();

  reach.start();
  api.monitor();
  clock.advance(5_000);
  mock.emit({ ...CONNECTED_WIFI, cost: { metered: observed(true) } });

  expect(probe.calls).toHaveLength(1);
});

test("T113 without an interval a monitor never polls", async () => {
  const { reach, probe, api, clock } = createEndpointReach();

  reach.start();
  api.monitor();
  probe.fail();
  await settle();
  clock.advance(60 * 60_000);

  expect(probe.calls).toHaveLength(1);
  expect(api.state.get().status).toBe("unknown");
});

test("an interval checks again from each completion, never catching up", async () => {
  const { reach, probe, api, clock } = createEndpointReach({
    endpoint: { monitoring: { interval: 60_000, allowWithoutActivity: true } },
  });

  reach.start();
  api.monitor();
  clock.advance(5_000);
  probe.pass();
  await settle();
  clock.advance(59_999);

  expect(probe.calls).toHaveLength(1);

  clock.advance(1);
  expect(probe.calls).toHaveLength(2);

  clock.skip(10 * 60_000);
  clock.runDue();
  expect(probe.calls).toHaveLength(2);
});

test("jitter only ever delays an interval", async () => {
  const { reach, probe, api, clock } = createEndpointReach({
    endpoint: {
      monitoring: { interval: 10_000, jitter: 0.5, allowWithoutActivity: true },
    },
  });

  clock.setRandom(0.5);
  reach.start();
  api.monitor();
  probe.pass();
  await settle();
  clock.advance(12_499);

  expect(probe.calls).toHaveLength(1);

  clock.advance(1);
  expect(probe.calls).toHaveLength(2);
});

test("T115 automatic checks wait for the foreground when an activity source exists", () => {
  const activities: ("background" | "unknown")[] = ["background", "unknown"];

  for (const activity of activities) {
    const { reach, probe, api } = createEndpointReach({ activity });

    reach.start();
    api.monitor();

    expect(probe.calls).toHaveLength(0);
    expect(reach.diagnostics.get().counters.skippedChecks).toBe(1);
  }
});

test("T116 a manual check in the background is still the caller's decision", () => {
  const { reach, probe, api } = createEndpointReach({
    activity: "background",
  });

  reach.start();
  api.check();

  expect(probe.calls).toHaveLength(1);
});

test("T117 a return to the foreground refreshes the source and checks nothing unmonitored", () => {
  const { reach, mock, probe, setActivity } = createEndpointReach({
    activity: "background",
  });

  reach.start();
  setActivity("foreground");

  expect(mock.stats().refreshes).toBe(1);
  expect(probe.calls).toHaveLength(0);
});

test("T091 a return to the foreground ends older results and admits only foreground triggers", async () => {
  const { reach, probe, api, setActivity, clock } = createEndpointReach({
    activity: "foreground",
    endpoint: { monitoring: { on: ["foreground"] } },
  });

  reach.start();

  const first = api.check();

  probe.pass();
  await first;
  api.monitor();

  expect(probe.calls).toHaveLength(1);

  setActivity("background");
  clock.advance(5_000);
  setActivity("foreground");

  expect(api.state.get()).toMatchObject({
    status: "unknown",
    freshness: "stale",
    checking: true,
  });
  expect(probe.calls).toHaveLength(2);
});

test("T118 without a foreground trigger a return to the foreground checks nothing", async () => {
  const { reach, probe, api, setActivity, clock } = createEndpointReach({
    activity: "foreground",
  });

  reach.start();
  api.monitor();
  probe.pass();
  await settle();
  setActivity("background");
  clock.advance(5_000);
  setActivity("foreground");

  expect(probe.calls).toHaveLength(1);
});

test("entering the background ends automatic-only work and keeps a manual caller's", () => {
  const automatic = createEndpointReach({ activity: "foreground" });

  automatic.reach.start();
  automatic.api.monitor();
  automatic.setActivity("background");

  expect(automatic.probe.calls[0]?.context.signal.aborted).toBe(true);
  expect(automatic.api.state.get().lastAttempt?.status).toBe("aborted");

  const manual = createEndpointReach({ activity: "foreground" });

  manual.reach.start();
  manual.api.monitor();
  manual.api.check();
  manual.setActivity("background");

  expect(manual.probe.calls[0]?.context.signal.aborted).toBe(false);
  expect(manual.api.state.get().checking).toBe(true);
});

test("T119 a native report of no path skips automatic checks, never a manual one", () => {
  const { reach, mock, probe, api } = createEndpointReach({
    network: {
      initial: {
        connection: { status: observed("disconnected", "native-path") },
        internet: { status: observed("offline", "native-path") },
      },
    },
  });

  reach.start();
  api.monitor();

  expect(probe.calls).toHaveLength(0);
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(1);

  api.check();
  expect(probe.calls).toHaveLength(1);
  expect(mock.stats().opens).toBe(1);
});

test("whenOffline attempt checks even without a path", () => {
  const { reach, probe, api } = createEndpointReach({
    endpoint: { monitoring: { whenOffline: "attempt" } },
    network: {
      initial: { internet: { status: observed("offline", "native-path") } },
    },
  });

  reach.start();
  api.monitor();

  expect(probe.calls).toHaveLength(1);
});

test("T120 a browser offline hint never skips a check", () => {
  const { reach, probe, api } = createEndpointReach({
    network: {
      initial: {
        connection: { status: observed("disconnected", "browser-hint") },
      },
    },
  });

  reach.start();
  api.monitor();

  expect(probe.calls).toHaveLength(1);
});

test("T121 releasing the last monitor cancels the pending start", async () => {
  const { reach, mock, probe, api, clock } = createEndpointReach();

  reach.start();

  const stop = api.monitor();

  probe.pass();
  await settle();
  clock.advance(100);
  mock.emit(CONNECTED_CELLULAR);
  stop();
  stop();
  clock.advance(10_000);

  expect(probe.calls).toHaveLength(1);
  expect(clock.pendingTimers()).toBe(0);
});

test("T122 the last monitor leaving ends automatic-only work, not a manual caller's", () => {
  const alone = createEndpointReach();

  alone.reach.start();
  alone.api.monitor()();

  expect(alone.probe.calls[0]?.context.signal.aborted).toBe(true);

  const shared = createEndpointReach();

  shared.reach.start();

  const stop = shared.api.monitor();
  const checking = shared.api.check();

  stop();
  shared.probe.pass();

  return expect(checking).resolves.toMatchObject({
    observation: { verdict: "pass" },
  });
});

test("T097 a manual check joins monitored work and outlives the monitor", async () => {
  const { reach, probe, api } = createEndpointReach();

  reach.start();

  const stop = api.monitor();
  const checking = api.check();

  expect(probe.calls).toHaveLength(1);

  stop();
  probe.pass();

  await expect(checking).resolves.toMatchObject({
    observation: { verdict: "pass" },
  });
});

test("T123 a monitor out of capacity skips without a hidden retry", async () => {
  const { reach, mock, probe, api, clock } = createEndpointReach({
    endpoint: { timeout: 1_000 },
    maxOutstandingChecks: 1,
  });

  reach.start();

  const stop = api.monitor();

  clock.advance(1_000);
  await settle();
  stop();
  api.monitor();
  clock.advance(60_000);

  expect(probe.calls).toHaveLength(1);
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(1);

  mock.emit(CONNECTED_CELLULAR);
  expect(probe.calls).toHaveLength(1);
});

test("T124 an unknown availability never keeps monitoring from checking", async () => {
  const { reach, mock, probe, api, clock } = createEndpointReach();

  reach.start();
  api.monitor();
  probe.fail();
  await settle();
  clock.advance(30_000);

  expect(api.available.get().status).toBe("unknown");

  mock.emit(CONNECTED_CELLULAR);
  expect(probe.calls).toHaveLength(2);
});

test("a monitor's start trigger arrives once per runtime start", async () => {
  const { reach, probe, api, clock } = createEndpointReach();

  api.monitor();

  const lease = reach.start();

  probe.pass();
  await settle();
  lease.release();
  clock.advance(5_000);
  reach.start();

  expect(probe.calls).toHaveLength(2);
});

test("an interval goes on after a check it started is superseded", () => {
  const { reach, probe, api, clock } = createEndpointReach({
    endpoint: { monitoring: { interval: 10_000, allowWithoutActivity: true } },
  });

  reach.start();
  api.monitor();

  expect(probe.calls).toHaveLength(1);

  api.invalidate();
  clock.advance(10_000);

  expect(probe.calls).toHaveLength(2);
});

test("only a native report of no path skips a monitored check, never a hint of offline", () => {
  const { reach, mock, probe, api } = createEndpointReach();

  reach.start();
  mock.emit({
    connection: { status: observed("connected", "browser-hint") },
    internet: { status: observed("offline", "browser-hint") },
  });
  api.monitor();

  expect(probe.calls).toHaveLength(1);
});

test("a scope whose subscribe throws is reported, and the runtime still starts and monitors", () => {
  const reported: unknown[] = [];

  vi.spyOn(globalThis, "queueMicrotask").mockImplementation((task) => {
    try {
      task();
    } catch (error) {
      reported.push(error);
    }
  });

  const failure = new Error("session store broke");

  const failing = {
    get: (): string | null => "account",
    subscribe: (): (() => void) => {
      throw failure;
    },
  };

  const probe = createMockEndpoint({ staleAfter: 30_000, scope: failing });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  reach.endpoint("api").monitor();

  expect(() => reach.start()).not.toThrow();
  expect(probe.calls).toHaveLength(1);
  expect(reported).toEqual([failure]);
  expect(reach.diagnostics.get().counters.listenerErrors).toBe(1);
});

test("an unsubscribe that throws is reported, and the stop still completes", async () => {
  const reported: unknown[] = [];

  vi.spyOn(globalThis, "queueMicrotask").mockImplementation((task) => {
    try {
      task();
    } catch (error) {
      reported.push(error);
    }
  });

  const failure = new Error("session store broke");

  const failing = {
    get: (): string | null => "account",
    subscribe: () => () => {
      throw failure;
    },
  };

  const probe = createMockEndpoint({ staleAfter: 30_000, scope: failing });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock(),
    endpoints: { api: probe.definition },
  });

  const lease = reach.start();
  const checking = reach.endpoint("api").check();

  expect(() => lease.release()).not.toThrow();
  await expect(checking).rejects.toMatchObject({ code: "SUPERSEDED" });
  expect(reach.status.get()).toEqual({ state: "idle" });
  expect(reported).toEqual([failure]);
  expect(reach.diagnostics.get().counters.cleanupErrors).toBe(1);
});

test("a trigger during a check joins it, never starting another for a key read meanwhile", async () => {
  const key = { current: "account-a" };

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

  reach.start();
  api.check().catch(() => {});
  key.current = "account-b";
  api.monitor();

  expect(probe.calls).toHaveLength(1);
});

test("a trigger after the minimum interval starts at once and satisfies a delayed start", () => {
  const mock = createMockNetwork({ initial: CONNECTED_WIFI });
  const clock = createTestClock();
  let calls = 0;

  const reach = new Reach({
    adapter: mock.adapter,
    clock,
    endpoints: {
      api: {
        staleAfter: 30_000,
        check: () => {
          calls += 1;

          return { verdict: "pass", response: "received" };
        },
      },
    },
  });

  reach.start();
  reach.endpoint("api").monitor();
  clock.advance(100);
  mock.emit(CONNECTED_CELLULAR);
  clock.skip(1_000);
  mock.emit(CONNECTED_WIFI);

  expect(calls).toBe(2);

  clock.runDue();

  expect(calls).toBe(2);
});

test("the first automatic start runs at once, whatever the monotonic clock's origin", () => {
  const probe = createMockEndpoint({ staleAfter: 30_000 });

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock: createTestClock({ monotonic: -60_000 }),
    endpoints: { api: probe.definition },
  });

  reach.start();
  reach.endpoint("api").monitor();

  expect(probe.calls).toHaveLength(1);
});

test("an interval is armed when monitoring begins, not only after a check", () => {
  const { reach, probe, api, clock } = createEndpointReach({
    endpoint: {
      monitoring: {
        on: ["network-change"],
        interval: 10_000,
        allowWithoutActivity: true,
      },
    },
  });

  reach.start();
  api.monitor();

  expect(probe.calls).toHaveLength(0);

  clock.advance(10_000);

  expect(probe.calls).toHaveLength(1);
});

test("an owner that leaves while another arrives never starts monitoring again", async () => {
  const { reach, probe, api, clock } = createEndpointReach();

  reach.start();

  const release: { first: (() => void) | null } = { first: api.monitor() };

  probe.pass();
  await settle();
  clock.advance(5_000);

  reach.diagnostics.events.subscribe(({ type }) => {
    const { first } = release;

    if (type !== "monitor-acquired" || first === null) {
      return;
    }

    release.first = null;
    first();
  });

  api.monitor();

  expect(probe.calls).toHaveLength(1);
});

const OFFLINE: ObservationInput = {
  connection: { status: observed("disconnected", "native-path") },
  internet: { status: observed("offline", "native-path") },
};

test("a path that came back while the app was suspended starts the foreground check once the resume read answers", async () => {
  const { reach, mock, probe, api, setActivity } = createEndpointReach({
    activity: "foreground",
    endpoint: { monitoring: { on: ["foreground"] } },
    network: { initial: OFFLINE, refresh: "held" },
  });

  reach.start();
  api.monitor();
  setActivity("background");
  setActivity("foreground");

  // The cached offline is not trusted: the trigger is skipped, then offered again.
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(1);
  expect(probe.calls).toHaveLength(0);

  mock.resolveRefresh(CONNECTED_WIFI);
  await settle();

  expect(reach.state.get().internet.status).toBe("online");
  expect(probe.calls).toHaveLength(1);
});

test("a resume read that still says offline keeps the foreground check skipped", async () => {
  const { reach, mock, probe, api, setActivity } = createEndpointReach({
    activity: "foreground",
    endpoint: { monitoring: { on: ["foreground"] } },
    network: { initial: OFFLINE, refresh: "held" },
  });

  reach.start();
  api.monitor();
  setActivity("background");
  setActivity("foreground");
  mock.resolveRefresh(OFFLINE);
  await settle();

  expect(reach.state.get().internet.status).toBe("offline");
  expect(probe.calls).toHaveLength(0);
});

test("a recovery the resume read reports starts one check when network-change is a trigger too", async () => {
  const { reach, mock, probe, api, setActivity } = createEndpointReach({
    activity: "foreground",
    endpoint: { monitoring: { on: ["network-change", "foreground"] } },
    network: { initial: OFFLINE, refresh: "held" },
  });

  reach.start();
  api.monitor();
  setActivity("background");
  setActivity("foreground");
  mock.resolveRefresh(CONNECTED_WIFI);
  await settle();

  expect(probe.calls).toHaveLength(1);
});

// The network changed while the application was away, and only the read of the return finds out.
test.each(["with", "without"])(
  "a return on another network checks once more %s an event before the answer",
  async (event) => {
    const { reach, mock, probe, api, setActivity, clock } = createEndpointReach(
      {
        activity: "foreground",
        endpoint: { monitoring: { on: ["foreground"] } },
        network: { refresh: "held" },
      },
    );

    api.monitor();
    reach.start();
    setActivity("background");
    setActivity("foreground");
    expect(probe.calls).toHaveLength(1);

    if (event === "with") {
      mock.emit(CONNECTED_CELLULAR);
    }

    mock.resolveRefresh(CONNECTED_CELLULAR);
    await settle();

    expect(probe.calls[0]?.context.signal.aborted).toBe(true);

    clock.advance(1_000);
    expect(probe.calls).toHaveLength(2);

    // The answer of the first one comes too late.
    probe.fail();
    probe.pass();
    await settle();

    expect(api.state.get().status).toBe("available");
  },
);

test("a return on the same network, and a change after its read, check nothing more", async () => {
  const { reach, mock, probe, api, setActivity, clock } = createEndpointReach({
    activity: "foreground",
    endpoint: { monitoring: { on: ["foreground"] } },
    network: { refresh: "held" },
  });

  api.monitor();
  reach.start();
  setActivity("background");
  setActivity("foreground");
  mock.resolveRefresh(CONNECTED_WIFI);
  await settle();
  probe.pass();
  await settle();
  clock.advance(60_000);
  mock.emit(CONNECTED_CELLULAR);
  await settle();
  clock.advance(1_000);

  expect(probe.calls).toHaveLength(1);
});

test("a source that answers at once ends a read that the return started again", async () => {
  let answer: "held" | "at once" | "error" = "held";
  const activity = new ValueStore<Activity>({ phase: "foreground" });
  const reports: unknown[] = [];

  const reach = new Reach({
    clock: createTestClock(),
    activity: activity.observable,
    adapter: {
      name: "direct",
      available: () => true,
      open: () => ({
        native: null,
        capabilities: MOCK_CAPABILITIES,
        refresh: ({ emit }) => {
          if (answer === "held") {
            return new Promise(() => {});
          }

          if (answer === "error") {
            throw new Error("no permission");
          }

          if (answer === "at once") {
            emit(
              createObservation({
                connection: { type: observed("wifi", "native-path") },
              }),
            );

            return;
          }

          return assertUnreachable(answer);
        },
      }),
    },
  });

  const handleError = (error: unknown) => {
    reports.push(error);
  };

  process.on("uncaughtException", handleError);
  onTestFinished(() => {
    process.off("uncaughtException", handleError);
  });
  reach.start();

  const first = reach.refresh();

  answer = "at once";
  activity.update({ phase: "background" });
  activity.update({ phase: "foreground" });
  expect(await first).toMatchObject({
    status: "updated",
    state: { connection: { type: "wifi" } },
  });

  answer = "held";

  const second = reach.refresh();

  answer = "error";
  activity.update({ phase: "background" });
  activity.update({ phase: "foreground" });
  await expect(second).rejects.toMatchObject({ code: "SOURCE_ERROR" });
  await settle();
  expect(reports).toEqual([]);
});

test("a change that arrives in the background, before the read of the last return, checks nothing", async () => {
  const { reach, mock, probe, api, setActivity, clock } = createEndpointReach({
    activity: "foreground",
    endpoint: { monitoring: { on: ["foreground"] } },
    network: { refresh: "held" },
  });

  api.monitor();
  reach.start();
  setActivity("background");
  setActivity("foreground");
  setActivity("background");
  mock.emit(CONNECTED_CELLULAR);
  await settle();
  clock.advance(1_000);

  expect(probe.calls).toHaveLength(1);
});

test("an interval tick on a cached offline reads the source and checks once the path is back", async () => {
  const { reach, mock, probe, api, clock } = createEndpointReach({
    endpoint: {
      monitoring: {
        on: ["start"],
        interval: 5_000,
        allowWithoutActivity: true,
      },
    },
    network: { initial: OFFLINE, refresh: "held" },
  });

  reach.start();
  api.monitor();
  await settle();
  mock.resolveRefresh();
  await settle();

  clock.advance(5_000);
  await settle();
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(2);
  expect(probe.calls).toHaveLength(0);

  mock.resolveRefresh(CONNECTED_WIFI);
  await settle();

  expect(probe.calls).toHaveLength(1);
});

test("a monitor that skips offline asks the source once while a read is pending", async () => {
  const { reach, mock, api, clock } = createEndpointReach({
    endpoint: {
      monitoring: {
        on: ["start"],
        interval: 5_000,
        allowWithoutActivity: true,
      },
    },
    network: { initial: OFFLINE, refresh: "held" },
  });

  reach.start();
  api.monitor();
  await settle();
  clock.advance(5_000);
  await settle();

  expect(mock.stats().refreshes).toBe(1);
});

test("on a return to the foreground facts stay current with their old values until the read answers", async () => {
  const { reach, mock, setActivity } = createEndpointReach({
    activity: "foreground",
    network: { refresh: "held" },
  });

  reach.start();
  setActivity("background");
  mock.emit(OFFLINE);
  setActivity("foreground");

  expect(reach.state.get().internet.status).toBe("offline");
  expect(reach.state.get().evidence["internet.status"].status).toBe("current");

  mock.resolveRefresh(CONNECTED_WIFI);
  await settle();

  expect(reach.state.get().internet.status).toBe("online");
});

test("a change of internet status alone neither revokes a fresh result nor triggers a check", async () => {
  const { reach, mock, probe, api } = createEndpointReach({
    endpoint: { monitoring: { on: ["start", "network-change"] } },
  });

  reach.start();
  api.monitor();
  probe.pass();
  await settle();

  mock.emit({
    ...CONNECTED_WIFI,
    internet: { status: { status: "unknown", reason: "source-ambiguous" } },
  });
  mock.emit(CONNECTED_WIFI);

  expect(api.state.get()).toMatchObject({
    status: "available",
    freshness: "fresh",
  });
  expect(probe.calls).toHaveLength(1);
});

test("T117 a return to the foreground reads the source again although an older refresh is unanswered", async () => {
  const { reach, mock, setActivity } = createEndpointReach({
    activity: "foreground",
    network: { refresh: "held" },
  });

  reach.start();

  const before = reach.refresh();

  setActivity("background");
  setActivity("foreground");

  expect(mock.stats().refreshes).toBe(2);

  mock.resolveRefresh(CONNECTED_WIFI);
  mock.resolveRefresh(CONNECTED_WIFI);
  await before;
});

test("T117 a refresh whose deadline passed during the suspension does not stand in for the read of the return", async () => {
  const { reach, mock, setActivity, clock } = createEndpointReach({
    activity: "foreground",
    network: { refresh: "held" },
  });

  reach.start();

  const before = reach.refresh();

  setActivity("background");
  clock.skip(60_000);
  setActivity("foreground");
  clock.runDue();
  mock.resolveRefresh(CONNECTED_WIFI);
  mock.resolveRefresh(CONNECTED_WIFI);

  await expect(before).resolves.toMatchObject({ status: "unchanged" });

  expect(mock.stats().refreshes).toBe(2);
  expect(reach.state.get().evidence["connection.status"].status).toBe(
    "current",
  );
});

test("T044 T117 who waits for a refresh across the background gets the read of the return, and not the one before", async () => {
  const { reach, mock, setActivity } = createEndpointReach({
    activity: "foreground",
    network: { refresh: "held" },
  });

  reach.start();

  const before = reach.refresh();

  setActivity("background");
  setActivity("foreground");
  mock.resolveRefresh(CONNECTED_CELLULAR);
  await settle();

  expect(reach.state.get().connection.type).toBe("wifi");
  expect(reach.status.get()).toEqual({ state: "running", refreshing: true });

  mock.resolveRefresh(CONNECTED_WIFI);

  expect((await before).state.connection.type).toBe("wifi");
  expect(reach.status.get()).toEqual({ state: "running", refreshing: false });
});

test("T117 the answer of a read from before the background is dropped, also after the read of the return", async () => {
  const contexts: ((type: "wifi" | "cellular") => void)[] = [];
  const activity = new ValueStore<Activity>({ phase: "foreground" });

  const reach = new Reach({
    clock: createTestClock(),
    activity: activity.observable,
    adapter: {
      name: "slow",
      available: () => true,
      open: () => ({
        native: null,
        capabilities: MOCK_CAPABILITIES,
        refresh: ({ emit }) =>
          new Promise((resolve) => {
            contexts.push((type) => {
              emit(
                createObservation({
                  connection: { type: observed(type, "native-path") },
                }),
              );
              resolve();
            });
          }),
      }),
    },
  });

  reach.start();

  const refreshing = reach.refresh();

  activity.update({ phase: "background" });
  activity.update({ phase: "foreground" });
  contexts[1]?.("cellular");
  await refreshing;
  contexts[0]?.("wifi");

  expect(reach.state.get().connection.type).toBe("cellular");
});

test("T115 a monitor that begins as the runtime runs again in the background waits for the foreground", () => {
  const { reach, probe, api, setActivity } = createEndpointReach({
    activity: "foreground",
  });

  reach.start().release();
  setActivity("background");
  reach.status.subscribe(() => {
    if (reach.status.get().state === "running") {
      api.monitor();
    }
  });
  reach.start();

  expect(probe.calls).toHaveLength(0);
});

// A well-behaved client: it rejects as soon as its signal aborts, as fetch does.
const createClient = () => {
  const calls: ProbeContext[] = [];

  return {
    calls,
    check: (context: ProbeContext) => {
      calls.push(context);

      return new Promise<ProbeResult>((_, reject) => {
        context.signal.addEventListener("abort", () =>
          reject(new Error("aborted")),
        );
      });
    },
  };
};

test("T112 a network change checks every monitored endpoint again whose client honors abort", async () => {
  const mock = createMockNetwork({ initial: CONNECTED_WIFI });
  const clock = createTestClock();
  const [a, b, c] = [createClient(), createClient(), createClient()];

  const reach = new Reach({
    adapter: mock.adapter,
    clock,
    endpoints: {
      a: { check: a.check, staleAfter: 30_000 },
      b: { check: b.check, staleAfter: 30_000 },
      c: { check: c.check, staleAfter: 30_000 },
    },
  });

  reach.start();
  reach.endpoint("a").monitor();
  reach.endpoint("b").monitor();
  reach.endpoint("c").monitor();
  clock.advance(1_500);
  mock.emit(CONNECTED_CELLULAR);
  await settle();
  clock.advance(1_400);
  await settle();

  expect(reach.diagnostics.get().checks).toEqual({
    outstanding: 3,
    detached: 0,
  });
  expect([a, b, c].map(({ calls }) => calls.length)).toEqual([2, 2, 2]);
});

test("T123 a slot that comes back after the last monitor left starts nothing, and each skip starts one check at most", async () => {
  const { reach, probe, api, clock } = createEndpointReach({
    endpoint: { timeout: 1_000 },
    maxOutstandingChecks: 1,
  });

  reach.start();

  const stop = api.monitor();

  clock.advance(1_000);
  stop();

  const again = api.monitor();

  again();
  probe.pass();
  await settle();

  expect(probe.calls).toHaveLength(1);

  api.monitor();
  clock.advance(1_000);
  probe.pass();
  await settle();
  clock.advance(60_000);

  expect(probe.calls).toHaveLength(2);
});

test("T115 T123 a trigger that waits for a slot is dropped in the background", async () => {
  const { reach, mock, probe, api, clock, setActivity } = createEndpointReach({
    activity: "foreground",
    maxOutstandingChecks: 1,
  });

  reach.start();
  api.monitor();
  clock.advance(1_000);
  mock.emit(CONNECTED_CELLULAR);
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(1);

  setActivity("background");
  probe.pass();
  await settle();

  expect(probe.calls).toHaveLength(1);
  expect(reach.diagnostics.get().counters.skippedChecks).toBe(1);
});

test("T111 a monitor that is released twice leaves the demand of the others", async () => {
  const { reach, mock, probe, api, clock } = createEndpointReach();

  reach.start();

  const release = api.monitor();

  api.monitor();
  probe.pass();
  await settle();
  release();
  release();
  clock.advance(5_000);
  mock.emit(CONNECTED_CELLULAR);

  expect(probe.calls).toHaveLength(2);
});

test("T044 T117 five returns to the foreground while the source hangs are one answer, the deadline of the last read and no timer", async () => {
  const { reach, mock, clock, setActivity } = createEndpointReach({
    activity: "foreground",
    network: { refresh: "held" },
  });

  const lease = reach.start();
  const answers: string[] = [];

  const ask = () => {
    reach.refresh().then(
      ({ status }) => answers.push(status),
      (error: unknown) =>
        answers.push(error instanceof ReachError ? error.code : "unexpected"),
    );
  };

  ask();

  for (let time = 0; time < 5; time += 1) {
    clock.advance(9_000);
    setActivity("background");
    setActivity("foreground");
    ask();
  }

  expect(mock.stats().refreshes).toBe(6);

  clock.advance(9_999);
  await settle();
  expect(answers).toEqual([]);

  clock.advance(1);
  await settle();
  expect(answers).toEqual(answers.map(() => "SOURCE_TIMEOUT"));
  expect(answers).toHaveLength(6);

  lease.release();
  expect(clock.pendingTimers()).toBe(0);
});

test("T115 monitoring goes on when a listener brings the application back while the background ends the first check", () => {
  const activity = new ValueStore<Activity>({ phase: "foreground" });
  const clock = createTestClock();
  const first = createClient();
  const monitoring = { interval: 5_000 };
  let seconds = 0;

  const reach = new Reach({
    adapter: createMockNetwork({ initial: CONNECTED_WIFI }).adapter,
    clock,
    activity: activity.observable,
    endpoints: {
      first: { check: first.check, staleAfter: 30_000, monitoring },
      second: {
        check: () => {
          seconds += 1;

          return { verdict: "pass", response: "received" };
        },
        staleAfter: 30_000,
        monitoring,
      },
    },
  });

  reach.start();
  reach.endpoint("first").monitor();
  reach.endpoint("second").monitor();
  reach.diagnostics.events.subscribe(({ type }) => {
    if (type === "check-aborted") {
      activity.update({ phase: "foreground" });
    }
  });
  activity.update({ phase: "background" });

  expect(activity.get().phase).toBe("foreground");

  const before = seconds;

  clock.advance(10_000);

  expect(seconds).toBeGreaterThan(before);
});
