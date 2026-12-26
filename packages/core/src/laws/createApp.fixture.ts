import {
  INTERVAL,
  MIN_INTERVAL,
  PASSING,
  STALE_AFTER,
  TIMEOUT,
} from "src/laws/constants.fixture";
import type { Act } from "src/laws/types/Act";
import type { Caller } from "src/laws/types/Caller";
import type { Story } from "src/laws/types/Story";
import { createMockEndpoint } from "src/mock/createMockEndpoint";
import { createMockNetwork } from "src/mock/createMockNetwork";
import { createTestClock } from "src/mock/createTestClock";
import { observed } from "src/mock/observed";
import type { ObservationInput } from "src/mock/types/ObservationInput";
import type { Activity } from "src/types/Activity";
import type { ObservableValue } from "src/types/ObservableValue";
import type { RuntimeLease } from "src/types/RuntimeLease";
import { assertUnreachable } from "src/utils/internal/common/assertUnreachable";
import { ValueStore } from "src/utils/internal/observable/ValueStore";
import { Reach } from "src/utils/Reach";

const WIFI: ObservationInput = {
  connection: {
    status: observed("connected", "native-path"),
    type: observed("wifi", "native-path"),
  },
  internet: { status: observed("online", "provider-report") },
};

const NO_PATH: ObservationInput = {
  connection: {
    status: observed("disconnected", "native-path"),
    type: observed("none", "native-path"),
  },
  internet: { status: observed("offline", "native-path") },
};

/**
 * One application that listens to everything Reach can tell, over a mock source and one monitored,
 * scoped endpoint. Each callback has a number, and the one that the story names does something itself.
 */
export const createApp = ({ open, inside }: Pick<Story, "open" | "inside">) => {
  const clock = createTestClock({ now: 1_000 });
  const mock = createMockNetwork({ initial: WIFI, open });
  const account = new ValueStore<string | null>("ada");
  const activity = new ValueStore<Activity>("foreground");
  const problems: string[] = [];
  const callers: Caller[] = [];
  const leases: RuntimeLease[] = [];
  const monitors: (() => void)[] = [];
  const heard: { name: string; last: unknown; get: () => unknown }[] = [];
  let callbacks = 0;
  let checks = 0;
  let isDisposed = false;
  let planned: Act | null = null;

  const probe = createMockEndpoint({
    staleAfter: STALE_AFTER,
    timeout: TIMEOUT,
    scope: account.observable,
    monitoring: {
      on: ["start", "network-change", "scope-change", "foreground"],
      interval: INTERVAL,
      minInterval: MIN_INTERVAL,
    },
  });

  const handleCallback = () => {
    const at = callbacks;

    callbacks += 1;

    if (inside?.at === at) {
      performSafely(inside.act);
    }

    if (planned !== null) {
      const act = planned;

      planned = null;
      performSafely(act);
    }
  };

  const reach = new Reach({
    clock,
    activity: activity.observable,
    adapter: {
      ...mock.adapter,
      open: (context) => {
        context.onDispose(handleCallback);

        return mock.adapter.open(context);
      },
    },
    endpoints: {
      api: {
        ...probe.definition,
        check: (context) => {
          if (context.scope !== account.get()) {
            problems.push("a request for an account that is not signed in");
          }

          context.signal.addEventListener("abort", handleCallback);
          handleCallback();

          return probe.definition.check(context);
        },
      },
    },
  });

  const api = reach.endpoint("api");

  const listen = (name: string, value: ObservableValue<unknown>) => {
    const entry = { name, last: value.get(), get: value.get };

    heard.push(entry);
    value.subscribe(() => {
      entry.last = value.get();
      handleCallback();
    });
  };

  listen("state", reach.state);
  listen("status", reach.status);
  listen("endpoint", api.state);
  listen("condition", reach.condition({ internet: "online" }));
  reach.diagnostics.events.subscribe(handleCallback);

  const wait = (
    kind: Caller["kind"],
    ask: (signal: AbortSignal) => Promise<unknown>,
  ) => {
    const caller: Caller = {
      kind,
      controller: new AbortController(),
      settled: 0,
    };

    const settle = () => {
      caller.settled += 1;
    };

    callers.push(caller);
    ask(caller.controller.signal).then(settle, settle);
  };

  const start = () => {
    if (isDisposed) {
      return;
    }

    const lease = reach.start();

    // A callback inside of `start()` may have ended everything, and then nobody holds anything.
    if (!isDisposed) {
      leases.push(lease);
    }

    wait("ready", () => lease.ready);
  };

  const perform = (act: Act): void => {
    const unanswered = probe.calls.find((call) => !call.settled());

    if (act === "start") {
      start();
    } else if (act === "release") {
      leases.shift()?.release();
    } else if (act === "check") {
      checks += 1;
      wait("check", (signal) => api.check({ signal }));
    } else if (act === "give up") {
      callers
        .find(({ kind, settled }) => kind !== "ready" && settled === 0)
        ?.controller.abort();
    } else if (act === "monitor") {
      if (!isDisposed) {
        monitors.push(api.monitor());
      }
    } else if (act === "stop monitoring") {
      monitors.shift()?.();
    } else if (act === "invalidate") {
      api.invalidate();
    } else if (act === "refresh") {
      wait("refresh", (signal) => reach.refresh({ signal }));
    } else if (act === "sign in") {
      account.update(account.get() === "bob" ? "ada" : "bob");
    } else if (act === "sign out") {
      account.update(null);
    } else if (act === "to the background") {
      activity.update("background");
    } else if (act === "to the foreground") {
      activity.update("foreground");
    } else if (act === "wifi") {
      mock.emit(WIFI);
    } else if (act === "no path") {
      mock.emit(NO_PATH);
    } else if (act === "gap") {
      mock.invalidate();
    } else if (act === "source error") {
      mock.reportError(new Error("the source broke"));
    } else if (act === "source opens") {
      answerOpen(mock.resolveOpen);
    } else if (act === "source refuses") {
      answerOpen(() => mock.rejectOpen(new Error("refused")));
    } else if (act === "pass") {
      unanswered?.resolve({ verdict: "pass", response: "received" });
    } else if (act === "fail") {
      unanswered?.resolve({ verdict: "fail", response: "received" });
    } else if (act === "throw") {
      unanswered?.reject(new Error("the check is broken"));
    } else if (act === "time") {
      // No host runs a timer inside of a callback: there the time only passes, and the timers are late.
      clock.skip(PASSING);
    } else if (act === "dispose") {
      isDisposed = true;
      leases.length = 0;
      reach.dispose();
    } else {
      assertUnreachable(act);
    }
  };

  let opensToAnswer = 0;

  const answerOpen = (answer: () => void) => {
    if (open === "sync" || opensToAnswer >= mock.stats().opens) {
      return;
    }

    opensToAnswer += 1;
    answer();
  };

  const performSafely = (act: Act) => {
    try {
      perform(act);
    } catch (error) {
      problems.push(`"${act}" threw ${String(error)}`);
    }
  };

  return {
    reach,
    api,
    clock,
    probe,
    account,
    activity,
    problems,
    callers,
    leases,
    monitors,
    heard,
    source: mock.stats,
    callbacks: () => callbacks,
    checks: () => checks,
    isDisposed: () => isDisposed,
    /** The next callback, whichever it is, does this. */
    plan: (act: Act) => {
      planned = act;
    },
    perform: (act: Act) => {
      performSafely(act);
      clock.runDue();
    },
  };
};
