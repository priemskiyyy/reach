import { assert, choice, host, test } from "@anomaly/tear/mbt";
import { createApp } from "src/laws/createApp.fixture";
import { findBroken } from "src/laws/findBroken.fixture";
import { listActs } from "src/laws/listActs.fixture";
import type { Act } from "src/laws/types/Act";
import type { App } from "src/laws/types/App";
import { flush } from "src/world/flush.fixture";

/*
 * Who answers first. The source opens late or not at all, a check ends after its time, and reports,
 * account switches, leases and the end come in between, also from inside of a callback.
 *
 * `orders.test.ts` plays every short story with the same promises. This one plays long ones, and Tear
 * shortens what fails.
 */

type Move = { act: Act; inside: boolean };

const observe = (app: App) => {
  const { state } = app.reach.status.get();
  const { status, checking } = app.api.state.get();

  return {
    broken: findBroken(app),
    isDisposed: app.isDisposed(),
    isRunning: state === "running",
    isFailed: state === "error",
    isAvailable: status === "available",
    isChecking: checking,
    abandoned: app.probe.calls.filter(
      ({ context, settled }) => context.signal.aborted && !settled(),
    ).length,
  };
};

const application = host<App, Move, null, ReturnType<typeof observe>>({
  open: () => createApp({ open: "held", inside: null }),
  act: async (app, { act, inside }) => {
    if (inside) {
      app.plan(act);
    } else {
      app.perform(act);
    }

    await flush();

    return null;
  },
  observe,
  close: (app) => app.reach.dispose(),
});

// Without these a story hardly gets anywhere, and the end ends all of it.
const WEIGHTS: Partial<Record<Act, number>> = {
  start: 20,
  monitor: 10,
  check: 16,
  "source opens": 24,
  pass: 24,
  release: 2,
  "sign out": 2,
  "source refuses": 3,
  dispose: 1,
};

const CHOICES = listActs("held").flatMap((act) => [
  choice<Move>({ act, inside: false }, WEIGHTS[act] ?? 4),
  choice<Move>({ act, inside: true }, 1),
]);

export default test<Move, undefined, { application: typeof application }>({
  id: "who-answers-first",
  description:
    "Late answers, reports, account switches, leases and the end in any order, also from inside of a callback: every promise of the docs holds after each of them.",
  maxSteps: 40,
  hosts: { application },
  cover: {
    "an answer counted": 10,
    "a source failed to open": 5,
    "an abandoned check still ran": 10,
    "it ended while a check ran": 1,
  },
  choices: () => CHOICES,
  act: ({ hosts }, move) => {
    hosts.application.send(move);
  },
  check: (world) => {
    const seen = world.snapshots.application;

    if (seen.isAvailable) {
      world.collect("an answer counted");
    }

    if (seen.isFailed) {
      world.collect("a source failed to open");
    }

    if (seen.abandoned > 0) {
      world.collect("an abandoned check still ran");
    }

    if (seen.isDisposed && seen.abandoned > 0) {
      world.collect("it ended while a check ran");
    }

    assert(
      seen.broken === null,
      `every promise holds, and not: ${seen.broken ?? ""}`,
    );
  },
});
