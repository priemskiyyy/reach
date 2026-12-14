---
name: endpoint-checks
description: "Use when checking whether your own service answers with Reach
  (@priemskiyyy/reach): endpoints in new Reach options, network.endpoint(name),
  check() with joined callers, timeouts, SUPERSEDED, PROBE_ERROR and
  CAPACITY_EXHAUSTED, endpoint state and freshness, staleAfter and
  invalidate(), the available condition, monitor() with a monitoring policy
  (on, interval, minInterval, jitter, whenOffline, allowWithoutActivity),
  checking again after a network change or a return to the foreground,
  scoping results to the signed-in account, and a custom check function. Not
  for writing the HTTP request itself (@priemskiyyy/reach-http's
  http-endpoint) or deciding with conditions (network-conditions)."
metadata:
  purpose: "Teach that endpoint checks happen only on demand, through check() or a held monitor(), with results that expire, end on network and account changes and never become network facts, so agents stop polling, retrying in loops or expecting observers to check."
  type: core
  library: "@priemskiyyy/reach"
  library_version: "0.1.0"
sources:
  - src/types/EndpointDefinition.ts
  - src/types/EndpointHandle.ts
  - src/types/EndpointState.ts
  - src/types/MonitoringPolicy.ts
  - src/utils/internal/endpoints/resolveEndpoint.ts
  - priemskiyyy/reach:docs/endpoints.md
  - priemskiyyy/reach:docs/monitoring.md
  - priemskiyyy/reach:docs/troubleshooting.md
requires:
  - reach-runtime
---

# Endpoint checks

Read reach-runtime first. The network facts say what the device's source reported. An endpoint adds your own evidence: whether a service you name answered, when, and for which account. Nothing checks an endpoint unless something asks: `check()` asks once, and `monitor()` asks for as long as it is held. Its failure is that endpoint's, never the network's.

## Setup

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";
import { account } from "src/session";

export const network = new Reach({
  adapter: browser(),
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      test: ({ status }) => status === "ready",
      staleAfter: 30_000,
      timeout: 3_000,
    }),
    account: http({
      request: ({ signal, scope }) =>
        client.account.health({ account: scope, signal }),
      staleAfter: 60_000,
      scope: account,
    }),
  },
});
```

`http()` from `@priemskiyyy/reach-http` builds a definition over your own client; read its http-endpoint skill to write the request. `network.endpoint(name)` accepts only the declared names (another name fails to compile) and returns a stable handle with `state`, `available`, `check()`, `monitor()` and `invalidate()`. Definitions are validated at construction: `staleAfter` is required, `timeout` defaults to 5,000 ms, and both must be positive whole milliseconds.

## Core Patterns

### Check once, on demand

```ts
import { ReachError } from "@priemskiyyy/reach";
import { network } from "src/network";

export const checkApi = async () => {
  try {
    const { observation, state } = await network.endpoint("api").check();

    return { verdict: observation.verdict, status: state.status };
  } catch (error) {
    if (error instanceof ReachError) {
      return { verdict: null, status: error.code };
    }

    throw error;
  }
};
```

- A failing endpoint is not a rejection: it resolves with `observation.verdict` `fail`, and `inconclusive` is a third answer.
- A caller who asks while a check runs joins it: two callers, one request. Each can cancel only its own wait with `check({ signal })`; when the last caller leaves and no monitor owns the check, the check is aborted.
- A check that outlives its `timeout` fails with the reason `timeout`, even when its answer arrives a moment later.
- `check()` rejects with `SUPERSEDED` when a connection change, a scope change or a stop makes its answer meaningless (its result is never committed), `PROBE_ERROR` when the check's own code throws (the previous result stays), `CAPACITY_EXHAUSTED` when `maxOutstandingChecks` checks are still running, `SCOPE_UNAVAILABLE` when a scoped endpoint has no key, `ABORTED` for the caller's own signal, `NOT_STARTED` without a lease, and `DISPOSED` when the Reach is disposed, before or during the check.
- While the runtime is starting, `check()` waits for it to run.

### Read what is known now

```ts
import { network } from "src/network";

const api = network.endpoint("api");
const { status, freshness, checking, lastObservation } = api.state.get();

if (status === "unknown" && lastObservation !== null) {
  const seconds = Math.round(
    (Date.now() - lastObservation.completedAt) / 1_000,
  );

  console.info(`The API answered ${lastObservation.verdict} ${seconds}s ago`);
}

console.info(status, freshness, checking);
```

| Field             | Means                                                                                           |
| ----------------- | ----------------------------------------------------------------------------------------------- |
| `status`          | `available` or `unavailable` only while the last result is fresh; else `unknown`                |
| `freshness`       | `never` checked, `fresh` or `stale`                                                             |
| `checking`        | whether a check is running                                                                      |
| `scope`           | `unscoped`, or whether the scope has a key: `available` or `unavailable`                        |
| `lastObservation` | the last committed result: `check`, `verdict`, `response`, `reason`, times, `networkGeneration` |
| `lastAttempt`     | the last check started, including one aborted or superseded                                     |
| `error`           | what broke the latest attempt itself, such as a probe error; never a failed endpoint            |

A stale result stays in `lastObservation`, so a screen can show history without claiming it holds now. While a recheck runs, `status` stays what the last fresh result said. For decisions, read `available`, the condition over this state (see network-conditions).

### Know when a result stops counting

A result counts for `staleAfter` milliseconds from when it completed, a pass and a failure alike, then goes stale on its own. Expiry never starts a request. It also ends at once when:

- the connection's status or type changes, or the source reports a gap (a new generation);
- the scope key changes;
- the app returns to the foreground, when the Reach has an `activity` source;
- you call `invalidate()`, because something else told you it no longer holds.

```ts
import { network } from "src/network";

export const uploadFailed = () => {
  network.endpoint("api").invalidate();
};
```

A change of `internet.status` alone does neither: it is not a new generation. Set a monitoring `interval` where that matters.

### Monitor while something needs the answer

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import type { Activity, ObservableValue } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

const activity = {
  get: () =>
    document.visibilityState === "visible" ? "foreground" : "background",
  subscribe: (listener) => {
    document.addEventListener("visibilitychange", listener);

    return () => {
      document.removeEventListener("visibilitychange", listener);
    };
  },
} satisfies ObservableValue<Activity>;

export const network = new Reach({
  adapter: browser(),
  activity,
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      test: ({ status }) => status === "ready",
      staleAfter: 30_000,
      monitoring: {
        on: ["start", "network-change", "foreground"],
        interval: 15_000,
        minInterval: 2_000,
      },
    }),
  },
});
```

```ts
import { network } from "src/network";

export const watchApi = () => network.endpoint("api").monitor();
```

`monitor()` returns its own idempotent release. Every holder shares the endpoint's one `monitoring` policy: the first creates demand and the last release ends it, and diagnostics count the holders. A monitor checks only while the runtime runs (one held while idle is dormant) and, with an activity source, only in the foreground.

| Option                 | Default                       | Means                                                                                  |
| ---------------------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| `on`                   | `["start", "network-change"]` | the triggers; a list replaces the default                                              |
| `interval`             | `false`                       | also check this often, in milliseconds                                                 |
| `minInterval`          | 1,000                         | never start two automatic checks closer together; triggers inside it coalesce into one |
| `jitter`               | 0                             | delay each interval by up to this share of it, from 0 to 1                             |
| `whenOffline`          | `skip`                        | whether a native report of no path skips automatic checks                              |
| `allowWithoutActivity` | `false`                       | allow an `interval` with no activity source to pause it                                |

Triggers: `start` (the first monitor, or a runtime that starts while monitored), `network-change` (a new generation), `scope-change` (a new scope key) and `foreground` (a return to the foreground). The `foreground` trigger without an activity source, and an `interval` without one unless `allowWithoutActivity` is set, throw `INVALID_CONFIGURATION` at construction. Read [activity sources](../reach-runtime/references/activity.md) in reach-runtime for the React Native version.

A monitor is never a retry loop: a failure is not a trigger, so a failed endpoint stays unavailable until the next trigger, interval tick or manual `check()` replaces the result, until `invalidate()`, or until the result goes stale and the endpoint becomes unknown. Set an `interval` if the application must notice recovery on its own. A native report of no path skips automatic checks unless `whenOffline` is `attempt`; a browser hint never skips one, and a manual `check()` always runs.

### Scope results to the signed-in account

`scope` is an `ObservableValue<string | null>`, such as the signed-in account's id. While it is `null`, the endpoint does not check: `check()` rejects with `SCOPE_UNAVAILABLE` and `available` is `unknown` with `scope-unavailable`. A new key supersedes the old key's check and clears its history at once, whether or not anything observes the endpoint, so one account's answer never speaks for another. The check receives the key as `scope`. No state, condition or diagnostic ever contains the key.

### Write a check without HTTP

```ts
import type { EndpointDefinition } from "@priemskiyyy/reach";

type Socket = { ping: (options: { signal: AbortSignal }) => Promise<boolean> };

export const socketEndpoint = (socket: Socket): EndpointDefinition => ({
  staleAfter: 20_000,
  check: async ({ signal }) => {
    const answered = await socket.ping({ signal });

    return answered
      ? { verdict: "pass", response: "received" }
      : { verdict: "fail", response: "received", reason: "no-pong" };
  },
});
```

A check receives `{ signal, scope }` and returns `{ verdict, response, reason? }`: `verdict` is `pass`, `fail` or `inconclusive`, and `response` is `received`, `not-observed` or `unknown`. A check that throws is a probe error, not a failed endpoint; catch what means "unavailable" yourself and return `fail`.

## Common Mistakes

### HIGH: Expecting observers to check

Reading `state` or `available`, subscribing, every binding hook and diagnostics send nothing. A hundred components watching an endpoint never check it. Call `check()`, or hold `monitor()` from the code that owns the feature. Source: docs/monitoring.md#demand-not-a-scheduler.

### HIGH: Polling or retrying with a timer

Wrong:

```ts
import { network } from "src/network";

setInterval(() => {
  network
    .endpoint("api")
    .check()
    .catch((error: unknown) => {
      console.warn("The API check could not run", error);
    });
}, 5_000);
```

Correct:

```ts
import { network } from "src/network";

export const stopWatchingApi = network.endpoint("api").monitor();
```

with `monitoring: { interval: 15_000 }` and an activity source in the definition. The timer checks in the background, ignores `minInterval`, survives every owner and runs before the runtime starts (each call rejects with `NOT_STARTED`). The monitor coalesces triggers, pauses in the background and stops with its last release. Source: docs/monitoring.md.

### HIGH: Treating a rejection as unavailability, or leaving it unhandled

A failed endpoint resolves with verdict `fail`. A rejection says the check could not answer: `SUPERSEDED` after a network change, `CAPACITY_EXHAUSTED`, `SCOPE_UNAVAILABLE`. Mapping every rejection to "API down" shows outages that never happened. A fire-and-forget `check()` without a `catch` loses why it could not answer, and a refused one (`NOT_STARTED`, `SCOPE_UNAVAILABLE`, `CAPACITY_EXHAUSTED`) becomes an unhandled rejection. Source: docs/endpoints.md#check.

### HIGH: Monitoring without an activity source

`monitoring: { interval: 15_000 }` or `on: ["foreground"]` without `activity` throws `INVALID_CONFIGURATION` when the Reach is constructed. Pass an activity source, or set `allowWithoutActivity: true` for an interval that may run in the background. Source: src/utils/internal/endpoints/resolveEndpoint.ts.

### HIGH: A monitor nobody releases

`monitor()` in a component or service without calling its release keeps demand alive after the owner is gone. Return the release from the effect or store it with the owner. Source: src/types/EndpointHandle.ts.

### HIGH: One account's result answering for another

A health check that depends on the signed-in user, without `scope`, keeps the previous user's result after a switch. Give the endpoint the account as `scope`; a `null` key while signed out refuses checks instead of failing them. Source: docs/endpoints.md#scopes.

### MEDIUM: Expecting a passed check to guarantee the next request

`available` met means a check passed recently. The request itself still handles its own failure, and one endpoint covers one service: a healthy API says nothing about upload storage or a third party's CDN. Define another endpoint or handle each request's failure. Source: docs/endpoints.md#what-an-endpoint-cannot-tell-you.

### MEDIUM: Checks that ignore their signal

A check whose client ignores `signal` keeps running after Reach stops waiting and holds one of `maxOutstandingChecks` (4) until it settles; enough of them and the next check rejects with `CAPACITY_EXHAUSTED`. `diagnostics.get().checks.detached` counts them. Pass the signal to your client. Source: docs/troubleshooting.md#why-did-capacity-become-exhausted-after-ignored-aborts.

## Completion

- Every endpoint that must be checked has an owner that calls `check()` or holds `monitor()` and releases it.
- `check()` callers handle rejections separately from a `fail` verdict.
- Decisions read `available` and map `unknown`; screens that show history read `lastObservation`.
- Endpoints that depend on the user have a `scope`; intervals have an activity source.
- `diagnostics.get().endpoints` shows the expected `monitors` count, and `checks.detached` stays at 0.
