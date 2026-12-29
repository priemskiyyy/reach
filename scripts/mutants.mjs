// Mistakes that somebody could make in this code. The tests have to notice each of them. See mutate.mjs.
// A survivor is either a missing test or dead code.

const RUNTIME = "packages/core/src/utils/internal/runtime/NetworkRuntime.ts";
const SCOPE = "packages/core/src/utils/internal/runtime/ResourceScope.ts";
const RECORD = "packages/core/src/utils/internal/endpoints/EndpointRecord.ts";
const MONITOR = "packages/core/src/utils/internal/endpoints/EndpointMonitor.ts";

const REGISTRY =
  "packages/core/src/utils/internal/endpoints/EndpointRegistry.ts";

const SCHEDULER =
  "packages/core/src/utils/internal/scheduling/DeadlineScheduler.ts";

const LISTENERS = "packages/core/src/utils/internal/observable/Listeners.ts";
const STORE = "packages/core/src/utils/internal/observable/ValueStore.ts";
const DERIVED = "packages/core/src/utils/internal/observable/DerivedValue.ts";

const CONDITION =
  "packages/core/src/utils/internal/conditions/deriveCondition.ts";

const EXPIRED = "packages/core/src/utils/internal/endpoints/isExpired.ts";

export const mutants = [
  // A return on another network is checked on that one.
  {
    file: REGISTRY,
    find: "      monitor.offerReturn();\n",
    replace: "",
    describes: "an endpoint left unknown by a return on another network",
  },
  {
    file: REGISTRY,
    find: "    network.reread().then(settled, settled);",
    replace: "    network.reread();",
    describes: "a network change long after a return taken for a part of it",
  },
  {
    file: "packages/core/src/utils/internal/runtime/NetworkRuntime.ts",
    find: "    return flight.promise;",
    replace: "    return session.refresh!.promise;",
    describes: "a read that ends at once looked for after its end",
  },
  // What nobody saw is unknown.
  {
    file: "packages/core/src/utils/internal/conditions/evaluateRequirements.ts",
    find: '    if (evidence.status !== "current") {',
    replace: '    if (evidence.status === "unknown") {',
    describes: "a stale or broken fact compared as if it held",
  },
  {
    file: "packages/core/src/utils/not.ts",
    find: "    return state;\n",
    replace: "    return MET_CONDITION_STATE;\n",
    describes: "the negation of unknown read as met",
  },
  {
    file: "packages/core/src/utils/any.ts",
    find: 'state.status === "unknown"',
    replace: "false",
    describes: "any() of unknown and unmet read as unmet",
  },
  {
    file: "packages/core/src/utils/internal/evidence/getFailedFacts.ts",
    find: '    if (evidence.status === "unsupported") {',
    replace: "    if (false) {",
    describes: "a fact that no source reports turned into an error",
  },
  {
    file: "packages/core/src/utils/internal/evidence/getStaleFacts.ts",
    find: '    if (evidence.status !== "current") {',
    replace: "    if (true) {",
    describes: "facts that stay current when the source stops",
  },
  // The order of reports.
  {
    file: RUNTIME,
    find: "intake.sequence <= session.committed",
    replace: "false",
    describes: "an old read that replaces a newer event",
  },
  {
    file: RUNTIME,
    find: "pending !== null && pending.sequence >= intake.sequence",
    replace: "false",
    describes: "an old read that replaces a newer event while the source opens",
  },
  {
    file: RUNTIME,
    find: "      session.committed = pending.sequence;",
    replace: "      session.committed = 0;",
    describes: "the place of the adopted report forgotten",
  },
  {
    file: RUNTIME,
    find: '    if (!this.#isLive(session)) {\n      this.#hooks.record("late-callback");',
    replace: '    if (false) {\n      this.#hooks.record("late-callback");',
    describes: "a report of a closed session believed",
  },
  {
    file: RUNTIME,
    find: "    if (generation === previous.generation) {",
    replace: "    if (true) {",
    describes: "a check that outlives the network it was started on",
  },
  {
    file: RUNTIME,
    find: '        getStaleFacts(state, "observation-gap"),\n        state.generation + 1,',
    replace:
      '        getStaleFacts(state, "observation-gap"),\n        state.generation,',
    describes: "a gap that starts no new generation",
  },
  {
    file: RUNTIME,
    find: "    if (isSameFacts(state, facts)) {\n      this.#hooks",
    replace: "    if (false) {\n      this.#hooks",
    describes: "an identical report published again",
  },
  // Leases, opening and the end.
  {
    file: RUNTIME,
    find: "    if (this.#leases.size > 0) {\n      return;",
    replace: "    if (false) {\n      return;",
    describes: "one owner's release that stops everybody",
  },
  {
    file: RUNTIME,
    find: "    if (lease.released) {\n      return;\n    }\n\n    lease.released = true;",
    replace: "    lease.released = true;",
    describes: "a lease that is released twice",
  },
  {
    file: RUNTIME,
    find: "    session.cancelOpening();\n\n    const { pending }",
    replace: "    const { pending }",
    describes: "the timer of an opening left behind",
  },
  {
    file: RUNTIME,
    find: '    if (!this.#isOpening(session)) {\n      this.#hooks.record("late-callback", { reason: "session" });\n\n      return;\n    }\n\n    let capabilities',
    replace: "    let capabilities",
    describes: "a source that opens after its last owner left, adopted",
  },
  {
    file: RUNTIME,
    find: '    if (this.#ownership.state === "FAILED" && signal?.aborted !== true) {',
    replace: "    if (false) {",
    describes: "a refresh that does not retry a failed opening",
  },
  {
    file: RUNTIME,
    find: "    this.#leases.clear();\n    this.#rejectWaiters(error);",
    replace: "    this.#leases.clear();",
    describes: "somebody who waits for a source that was disposed, for ever",
  },
  {
    file: RUNTIME,
    find: "    if (refresh !== null) {\n      refresh.cancel(error);",
    replace: "    if (false) {\n      refresh.cancel(error);",
    describes: "a refresh that never ends when its session does",
  },
  {
    file: RUNTIME,
    find: '    this.#publishStopped(ownership, stopped, "runtime-idle", IDLE_STATUS);\n    this.#hooks.record("session-stopped");\n    this.#endSession(ownership.session, stopped);',
    replace:
      '    this.#endSession(ownership.session, stopped);\n    this.#publishStopped(ownership, stopped, "runtime-idle", IDLE_STATUS);\n    this.#hooks.record("session-stopped");',
    describes: "cleanups that find a runtime which still says running",
  },
  {
    file: RUNTIME,
    find: '      return session.committed > sequence ? "superseded" : "unchanged";',
    replace: '      return "unchanged";',
    describes: "a refresh that was overtaken called unchanged",
  },
  {
    file: RUNTIME,
    find: "    if (this.#ownership !== failed) {",
    replace: "    if (false) {",
    describes: "a failure told over a source that was started meanwhile",
  },
  {
    file: SCOPE,
    find: "    this.#run(cleanup);\n  };\n\n  dispose",
    replace: "  };\n\n  dispose",
    describes: "a listener that a late adapter adds and nobody removes",
  },
  // Checks.
  {
    file: RECORD,
    find: "    if (flight !== null) {\n      flight.waiters.add(waiter);",
    replace: "    if (false) {\n      flight.waiters.add(waiter);",
    describes: "two callers, two requests",
  },
  {
    file: RECORD,
    find: "    if (flight.waiters.size > 0) {\n      return;\n    }\n\n    if (flight.monitored) {",
    replace: "    if (flight.monitored) {",
    describes: "one caller who gives up ends the check of the others",
  },
  {
    file: RECORD,
    find: "    if (flight.monitored) {\n      return;\n    }\n\n    this.#abort(flight);",
    replace: "    return;",
    describes: "a check that nobody waits for goes on",
  },
  {
    file: RECORD,
    find: "    this.#abort(flight);\n  };\n\n  /** Applies",
    replace: "  };\n\n  /** Applies",
    describes: "a monitored check that goes on in the background",
  },
  {
    file: RECORD,
    find: "clock.monotonic() >= flight.deadline",
    replace: "clock.monotonic() > flight.deadline",
    describes: "an answer at the very deadline accepted",
  },
  {
    file: RECORD,
    find: "    this.#observe(flight, TIMEOUT_OUTCOME);\n    flight.controller.abort();",
    replace: "    this.#observe(flight, TIMEOUT_OUTCOME);",
    describes: "a request that is not aborted at its deadline",
  },
  {
    file: RECORD,
    find: "      this.#settlements.notify();\n      flight.controller.abort();\n    });",
    replace: "      this.#settlements.notify();\n    });",
    describes: "a superseded request that is not aborted",
  },
  {
    file: RECORD,
    find: "    capacity.outstanding -= 1;",
    replace: "",
    describes: "a slot that is never given back",
  },
  {
    file: RECORD,
    find: "    if (flight.physical) {\n      this.#environment.capacity.detached += 1;",
    replace:
      "    if (flight.physical) {\n      this.#environment.capacity.outstanding -= 1;",
    describes: "an abandoned request that gives its slot back while it runs",
  },
  {
    file: RECORD,
    find: "      Object.freeze({ ...EMPTY_RECORD_STATE, scopeKey: reading.key }),",
    replace:
      "      Object.freeze({ ...this.#record.get(), scopeKey: reading.key }),",
    describes: "the answer of one account kept for the next",
  },
  {
    file: RECORD,
    find: '    this.#supersede(transaction, "scope-change", this.#createSuperseded());',
    replace: "",
    describes: "a request of the previous account that may still answer",
  },
  {
    file: RECORD,
    find: "    // A broken check is not a failed endpoint: the previous result stays until it expires.\n    this.#record.update(\n      Object.freeze({\n        ...this.#record.get(),",
    replace:
      "    this.#record.update(\n      Object.freeze({\n        ...EMPTY_RECORD_STATE,",
    describes: "a broken check that drops the last answer",
  },
  {
    file: EXPIRED,
    find: "  if (wall >= completion.wall + staleAfter) {",
    replace: "  if (false) {",
    describes: "an answer that survives a sleep of the device",
  },
  {
    file: EXPIRED,
    find: "monotonic >= completion.monotonic + staleAfter",
    replace: "monotonic > completion.monotonic + staleAfter",
    describes: "an answer that counts a moment too long",
  },
  {
    file: EXPIRED,
    find: "Math.abs(wallElapsed - monotonicElapsed) > CLOCK_SKEW_TOLERANCE",
    replace: "false",
    describes: "an answer trusted although the clocks disagree",
  },
  // Monitoring.
  {
    file: MONITOR,
    find: "lastStart === null || clock.monotonic() >= lastStart + minInterval",
    replace: "true",
    describes: "a burst of triggers that is a burst of requests",
  },
  {
    file: MONITOR,
    find: '    if (!this.#isForeground()) {\n      this.#skip("background");',
    replace: '    if (false) {\n      this.#skip("background");',
    describes: "an automatic check in the background",
  },
  {
    file: MONITOR,
    find: '    return evidence["internet.status"].basis === "native-path";',
    replace: "    return true;",
    describes: "a hint of the browser that stops monitoring",
  },
  {
    file: MONITOR,
    find: "      this.#confirmOffline(trigger);",
    replace: "",
    describes: "an old report of no path that nobody checks again",
  },
  {
    file: MONITOR,
    find: "    if (released) {\n        return;\n      }\n",
    replace: "    ",
    describes: "a monitor that is released twice",
  },
  {
    file: MONITOR,
    find: "    record.onSettle(() => this.#scheduleInterval());",
    replace: "",
    describes: "an interval that runs once",
  },
  {
    file: MONITOR,
    find: "    this.#cancelTimers();\n    this.#record.releaseAutomatic();",
    replace: "    this.#record.releaseAutomatic();",
    describes: "timers that go on after the last monitor",
  },
  {
    file: REGISTRY,
    find: "    network.advanceGeneration();",
    replace: "",
    describes: "an answer from before the background that still counts",
  },
  {
    file: REGISTRY,
    find: "    network.reread().then(settled, settled);",
    replace: "",
    describes: "a return to the foreground that reads nothing",
  },
  // What a listener does while the change that it hears of is still being made.
  {
    file: REGISTRY,
    find: "        if (this.#lastPhase !== next) {",
    replace: "        if (false) {",
    describes: "monitors paused by a background that a listener has ended",
  },
  {
    file: MONITOR,
    find: '    if (outcome === "overtaken") {\n      this.#scheduleInterval();\n',
    replace: '    if (outcome === "overtaken") {\n',
    describes: "an interval that ends with a check a new key overtook",
  },
  {
    file: RECORD,
    find: "    this.#endForeign(flight);\n\n    if (flight.settled) {\n      this.#release(flight);",
    replace: "    if (flight.settled) {\n      this.#release(flight);",
    describes: "a request for a key that a listener of its start replaced",
  },
  {
    file: CONDITION,
    find: "        return EVALUATION_ERROR_CONDITION_STATE;\n      }\n",
    replace:
      "        report(untold);\n        untold = null;\n\n        return EVALUATION_ERROR_CONDITION_STATE;\n      }\n",
    describes: "an onError called in the middle of the read that failed",
  },
  {
    file: DERIVED,
    find: "    return this.#tell() ? this.#readOnce() : value;",
    replace: "    this.#tell();\n\n    return value;",
    describes: "a read that answers what its onError has already repaired",
  },
  {
    file: DERIVED,
    find: "    if (this.#announced !== next) {\n      return;\n    }\n",
    replace: "",
    describes: "listeners told once more of what an onError brought them",
  },
  {
    file: REGISTRY,
    find: "    network.reread().then(settled, settled);",
    replace: "    network.refresh().catch(() => {});",
    describes:
      "a read from before the background taken for the one of the return",
  },
  {
    file: REGISTRY,
    find: "        isolate(unsubscribe, this.#environment.reportCleanupError);\n      }\n    });",
    replace: "      }\n    });",
    describes: "scope and activity listeners left behind by a stop",
  },
  {
    file: REGISTRY,
    find: "      if (subscriptions !== this.#subscriptions) {",
    replace: "      if (false) {",
    describes: "a listener left behind by a source that ends the session",
  },
  {
    file: REGISTRY,
    find: '    this.#lastPhase = "unknown";\n',
    replace: "",
    describes: "the activity of the last session believed in the next one",
  },
  {
    file: REGISTRY,
    find: "    this.#lastPhase = next;\n\n    if (next === previous) {",
    replace: "    this.#lastPhase = next;\n\n    if (false) {",
    describes:
      "a focus or a system dialog taken for a return to the foreground",
  },
  {
    file: REGISTRY,
    find: "        key = reading.key;",
    replace: "",
    describes: "a key that is offered once and never again",
  },
  {
    file: REGISTRY,
    find: "        if (reading.key === null) {\n          return;",
    replace: "        if (false) {\n          return;",
    describes: "a check offered because somebody signed out",
  },
  // Time and listeners.
  {
    file: SCHEDULER,
    find: "      if (earliest !== null && earliest.at <= deadline.at) {",
    replace: "      if (earliest !== null) {",
    describes: "a timer for the first deadline and not for the earliest",
  },
  {
    file: SCHEDULER,
    find: "    if (earliest.at > this.#clock.monotonic()) {\n      return null;",
    replace: "    if (false) {\n      return null;",
    describes: "a timer that fires early and runs what is not due",
  },
  {
    file: LISTENERS,
    find: "      if (this.#registrations.has(registration)) {",
    replace: "      if (true) {",
    describes: "a listener called after it left",
  },
  {
    file: STORE,
    find: "    this.#listeners.finish();",
    replace: "",
    describes: "listeners cut off by one that disposes",
  },
  {
    file: STORE,
    find: "    if (Object.is(this.#value, this.#notified)) {",
    replace: "    if (false) {",
    describes: "a value told twice",
  },
  {
    file: DERIVED,
    find: "    this.#cache = { inputs, value };",
    replace: "",
    describes: "a new object from each read",
  },
  {
    file: DERIVED,
    find: "    if (announced !== null && Object.is(announced.value, value)) {",
    replace: "    if (false) {",
    describes: "listeners told of a change that is none",
  },
  // What the search for bugs has fixed.
  {
    file: RUNTIME,
    find: "      if (isReplaced) {",
    replace: "      if (false) {",
    describes: "the late answer of a read that was replaced",
  },
  {
    file: RUNTIME,
    find: '      outcome = isSameFacts(this.state.get(), facts)\n        ? readChange()\n        : "superseded";',
    replace: '      outcome = "superseded";',
    describes: "a refresh that loses to its own answer",
  },
  {
    file: RECORD,
    find: "    this.reconcileScope();\n  }\n\n  // The timeout",
    replace: "  }\n\n  // The timeout",
    describes: "a check that answers for the account before",
  },
  {
    file: RECORD,
    find: "    this.#environment.freed.notify();",
    replace: "",
    describes: "nobody told of a slot that came back",
  },
  {
    file: MONITOR,
    find: "    this.#cancelPendingStart();\n    this.#cancelWaitingStart();",
    replace: "    this.#cancelPendingStart();",
    describes: "a trigger that outlives the last monitor",
  },
  {
    file: "packages/core/src/utils/internal/evidence/getFailedFacts.ts",
    find: '    if (capabilities[field].support === "unsupported") {',
    replace: "    if (false) {",
    describes: "an error about a fact that the source never observes",
  },
  {
    file: "packages/core/src/testing/testNetworkAdapter.ts",
    find: "state.revision > revision && !isLost",
    replace: "state.revision > revision",
    describes: "a suite that takes an error for a report",
  },
  {
    file: RUNTIME,
    find: "        session.refresh = null;\n        cancelDeadline();\n        this.#startRefresh(session, refresh, result);",
    replace:
      "        session.refresh = null;\n        this.#startRefresh(session, refresh, result);",
    describes: "the deadline of a read that was replaced",
  },
  {
    file: RUNTIME,
    find: "this.#startRefresh(session, refresh, result);",
    replace: "this.#startRefresh(session, refresh);",
    describes: "callers of a replaced read who wait for ever",
  },
  // The adapters, the bridge and the bindings.
  {
    file: "packages/adapters/browser/src/browser.ts",
    find: '    page.addEventListener("pagehide", handleGap);\n',
    replace: "",
    describes: "a page in the back/forward cache that is still observed",
  },
  {
    file: "packages/adapters/browser/src/browser.ts",
    find: '      connection?.removeEventListener("change", handleChange);\n',
    replace: "",
    describes: "a listener of Network Information left behind",
  },
  {
    file: "packages/adapters/browser/src/utils/readConnectionType.ts",
    find: "  if (connection?.type === undefined) {",
    replace: "  if (false) {",
    describes: "a browser without Network Information that says it could tell",
  },
  {
    file: "packages/adapters/netinfo/src/netInfo.ts",
    find: "    const initialRead = context.reserve();",
    replace: "    const initialRead = context;",
    describes: "the first read of NetInfo that beats a newer event",
  },
  {
    file: "packages/adapters/netinfo/src/utils/readNetInfoInternet.ts",
    find: '    return { status: "unknown", reason: "source-ambiguous" };',
    replace:
      '    return { status: "current", value: "offline", basis: "provider-report" };',
    describes: "a failed request of NetInfo called offline",
  },
  {
    file: "packages/adapters/netinfo/src/utils/readNetInfoMetered.ts",
    find: "  if (!metering) {",
    replace: "  if (false) {",
    describes: "the cellular flag of iOS read as metering",
  },
  {
    file: "packages/adapters/expo-network/src/expoNetwork.ts",
    find: "    const initialRead = context.reserve();",
    replace: "    const initialRead = context;",
    describes: "the first read of Expo that beats a newer event",
  },
  {
    file: "packages/adapters/expo-network/src/utils/trustsNoPath.ts",
    find: '  return report === "event";',
    replace: "  return true;",
    describes: "a read of iOS that timed out called no path",
  },
  {
    file: "packages/adapters/http/src/http.ts",
    find: "    if (context.signal.aborted) {",
    replace: "    if (false) {",
    describes: "an answer tested after its check was aborted",
  },
  {
    file: "packages/adapters/http/src/utils/sendRequest.ts",
    find: '    return { status: "rejected" };',
    replace: '    return { status: "resolved", data: await request(context) };',
    describes: "a rejected request sent twice",
  },
  {
    file: "packages/tanstack-query/src/toOnlineEventListener.ts",
    find: "      if (!installed) {",
    replace: "      if (false) {",
    describes: "Query told something after its cleanup",
  },
  {
    file: "packages/tanstack-query/src/toOnlineEventListener.ts",
    find: "      if (online === published) {",
    replace: "      if (false) {",
    describes: "Query told the same twice",
  },
  {
    file: "packages/react/src/context/ReachProvider.tsx",
    find: "    return lease.release;",
    replace: "",
    describes: "a lease of React that nobody releases",
  },
  {
    file: "packages/react/src/utils/createSelection.ts",
    find: "isEqual(last.selected, selected) ? last.selected : selected",
    replace: "selected",
    describes: "an equal selection that renders again",
  },
  {
    file: "packages/solid/src/context/ReachProvider.ts",
    find: "untrack(() => reach.start())",
    replace: "reach.start()",
    describes: "a Solid lease that depends on the signals of the scope",
  },
  {
    file: "packages/solid/src/primitives/internal/useSelectedValue.ts",
    find: "      untrack(() => {\n",
    replace: "      Promise.resolve().then(() => {\n",
    describes: "a Solid component that follows a moment late",
  },
  {
    file: "packages/vue/src/composables/internal/useSelectedValue.ts",
    find: "        snapshot.value = current.get();\n      },",
    replace: "      },",
    describes: "a Vue component that waits for the next change",
  },
  {
    file: "packages/vue/src/context/ReachProvider.ts",
    find: "onWatcherCleanup(network.start().release)",
    replace: "network.start()",
    describes: "a lease of Vue that nobody releases",
  },
  {
    file: "packages/svelte/src/context/ReachProvider.svelte",
    find: "untrack(() => network.start())",
    replace: "network.start()",
    describes: "a Svelte lease that depends on the state of the scope",
  },
  {
    file: "packages/svelte/src/utilities/internal/useSelectedValue.svelte.ts",
    find: "      return unsubscribe;",
    replace: "",
    describes: "a subscription of Svelte that nobody ends",
  },
];
