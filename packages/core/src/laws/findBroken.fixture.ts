import { MIN_INTERVAL } from "src/laws/constants.fixture";
import type { App } from "src/laws/types/App";
import { NETWORK_FIELDS } from "src/utils/constants/network";
import { READ_FIELD } from "src/world/readField.fixture";

type Law = { says: string; holds: (app: App) => boolean };

/** Reach can apply a new key only once it is told or reads it, so until then this need not hold. */
const onceTold =
  (holds: Law["holds"]): Law["holds"] =>
  (app) =>
    app.isUntold() || holds(app);

const waiting = ({ callers }: App, kind: string) =>
  callers.filter((caller) => caller.kind === kind && caller.settled === 0)
    .length;

const unanswered = ({ probe }: App) =>
  probe.calls.filter((call) => !call.settled());

const running = ({ probe }: App) =>
  probe.calls.filter(
    ({ context, settled }) => !context.signal.aborted && !settled(),
  );

/** What the docs promise at every moment, each in the words of a reader. */
const LAWS: Law[] = [
  {
    // docs/internals/architecture.md: a missing fact is never `false`.
    says: "a fact without current evidence reads unknown, and one with it does not",
    holds: ({ reach }) => {
      const state = reach.state.get();

      return NETWORK_FIELDS.every((field) => {
        const value = READ_FIELD[field](state);
        const isUnknown = value === "unknown" || value === null;

        return isUnknown === (state.evidence[field].status !== "current");
      });
    },
  },
  {
    // docs/lifecycle.md: the first lease opens the source, the last release closes it.
    says: "the source is open while a lease holds it, once, and never without one",
    holds: ({ reach, leases, source }) => {
      const { state } = reach.status.get();
      const isOpen = state === "starting" || state === "running";

      if (leases.length === 0) {
        return !isOpen && source().activeSessions === 0;
      }

      return (
        (isOpen || state === "error") &&
        source().activeSessions === (isOpen ? 1 : 0)
      );
    },
  },
  {
    // docs/internals/architecture.md: listeners are notified of every change.
    says: "who listens has heard what a read answers",
    holds: onceTold(({ heard }) =>
      heard.every(({ last, get }) => Object.is(last, get())),
    ),
  },
  {
    // docs/endpoints.md: a caller who asks while a check runs joins it.
    says: "one request runs at a time, and only while the endpoint says so",
    holds: onceTold(
      (app) => running(app).length === (app.api.state.get().checking ? 1 : 0),
    ),
  },
  {
    // docs/endpoints.md: a caller waits for a check, or for a source that opens.
    says: "nobody waits for a check that does not run",
    holds: onceTold((app) => {
      if (app.api.state.get().checking) {
        return true;
      }

      return (
        waiting(app, "check") === 0 ||
        app.reach.status.get().state === "starting"
      );
    }),
  },
  {
    // docs/monitoring.md: demand is held, and automatic checks wait for the foreground.
    says: "a check that nobody waits for any more is stopped",
    holds: (app) => {
      if (!app.api.state.get().checking || waiting(app, "check") > 0) {
        return true;
      }

      return (
        app.monitors.length > 0 && app.activity.get().phase === "foreground"
      );
    },
  },
  {
    // docs/monitoring.md: two automatic checks never start closer together.
    says: "monitoring sends no more than its minimum interval allows",
    holds: ({ probe, checks, clock }) =>
      probe.calls.length <=
      checks() + Math.floor(clock.monotonic() / MIN_INTERVAL) + 1,
  },
  {
    // docs/endpoints.md: one account's answer never speaks for another's.
    says: "an answer counts only for the account it was asked for",
    holds: ({ api, probe, account }) => {
      const { status, lastObservation } = api.state.get();

      if (account.get() === null) {
        return status === "unknown" && lastObservation === null;
      }

      return (
        status === "unknown" ||
        probe.calls.some(
          ({ context, settled }) =>
            context.scope === account.get() &&
            (settled() || context.signal.aborted),
        )
      );
    },
  },
  {
    // docs/lifecycle.md: disposal is terminal.
    says: "after the end nothing is left",
    holds: (app) => {
      if (!app.isDisposed()) {
        return true;
      }

      return (
        app.clock.pendingTimers() === 0 &&
        app.callers.every(({ settled }) => settled === 1) &&
        unanswered(app).every(({ context }) => context.signal.aborted) &&
        app.reach.status.get().state === "disposed"
      );
    },
  },
];

/** The first promise this application saw broken, or `null`. */
export const findBroken = (app: App): string | null => {
  const [problem] = app.problems;

  if (problem !== undefined) {
    return problem;
  }

  return LAWS.find(({ holds }) => !holds(app))?.says ?? null;
};
