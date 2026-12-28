---
name: endpoint-checks
description: "Use when checking whether your own API or service answers with
  @priemskiyyy/reach: declaring endpoints, checking once on demand, showing
  when the last check ran, keeping a check running while a screen needs it,
  checking again after a network change or a return to the app, keeping one
  account's result from answering for another, handling a check that could
  not run, and checking a socket or anything that is not HTTP. Not for
  writing the HTTP request (http-endpoint) or deciding what a feature does
  (network-conditions)."
metadata:
  purpose: "Teach that endpoint checks happen only on demand, through check() or a held monitor(), with results that expire, end on network and account changes and never become network facts, so agents stop polling, retrying in loops or expecting observers to check."
  type: core
  library: "@priemskiyyy/reach"
  library_version: "0.1.1"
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

Read reach-runtime first. The network facts say what the device's source reported. An endpoint adds your own evidence: whether a service you name answered, when, and for which account. Nothing checks an endpoint unless something asks. `check()` asks once, and `monitor()` asks for as long as it is held. A failure is that endpoint's, never the network's.

## Rules

- Check from the code that owns the feature, with `check()` or a held `monitor()`; observers never check (see Check once, on demand).
- Keep checks running with a monitoring policy and `monitor()`, never with a timer or a retry loop (see Monitor while something needs the answer).
- Handle a rejected `check()` apart from a `fail` verdict (see Check once, on demand).
- Decide from `available`, and show history from `lastObservation` (see Read what is known now).
- Give an endpoint that depends on the signed-in user a `scope` (see Scope results to the signed-in account).
- Pass the check's `signal` to your client.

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

- `http()` from `@priemskiyyy/reach-http` builds a definition over your own client. Read its http-endpoint skill to write the request.
- `network.endpoint(name)` accepts only the declared names, and another name fails to compile. It returns a stable handle that reads `state` and `available`. The handle also has `check()`, `monitor()` and `invalidate()`.
- Definitions are validated at construction. `staleAfter` is required, and `timeout` defaults to 5,000 ms. Both must be positive whole milliseconds.

## Core Patterns

### Check once, on demand

Use this when a user action or a feature needs a fresh answer now.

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

- A failing endpoint is not a rejection. It resolves with the verdict `fail`, and `inconclusive` is a third answer.
- A caller who asks while a check runs joins it: two callers, one request. Each can cancel only its own wait with `check({ signal })`. When the last caller leaves and no monitor owns the check, the check is aborted.
- A check that outlives its `timeout` fails with the reason `timeout`, even when its answer arrives a moment later.
- While the runtime is starting, `check()` waits for it to run.

A rejection means the check could not answer:

| Code                 | When                                                                       | What happens to the result   |
| -------------------- | -------------------------------------------------------------------------- | ---------------------------- |
| `SUPERSEDED`         | a connection change, a scope change or a stop makes the answer meaningless | never committed              |
| `PROBE_ERROR`        | the check's own code throws                                                | the previous result stays    |
| `CAPACITY_EXHAUSTED` | `maxOutstandingChecks` checks are still running                            | no check starts              |
| `SCOPE_UNAVAILABLE`  | a scoped endpoint has no key                                               | no check starts              |
| `ABORTED`            | the caller's own signal aborts its wait                                    | the check goes on for others |
| `NOT_STARTED`        | no lease holds the runtime                                                 | no check starts              |
| `DISPOSED`           | the Reach is disposed, before or during the check                          | never committed              |

### Read what is known now

Use this when a screen shows the endpoint's status or when it was last checked.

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

| Field             | Means                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------ |
| `status`          | available or unavailable only while the last result is fresh, otherwise unknown            |
| `freshness`       | never checked, fresh or stale                                                              |
| `checking`        | whether a check is running                                                                 |
| `scope`           | unscoped, or whether the scope has a key: available or unavailable                         |
| `lastObservation` | the last committed result: check, verdict, response, reason, times and `networkGeneration` |
| `lastAttempt`     | the last check started, including one aborted or superseded                                |
| `error`           | what broke the latest attempt itself, such as a probe error; never a failed endpoint       |

- A stale result stays in `lastObservation`, so a screen can show history without claiming it holds now.
- While a recheck runs, `status` stays what the last fresh result said.
- For decisions, read `available`, the condition over this state (see network-conditions).

### Know when a result stops counting

Use this when a result must not outlive what it was about.

```ts
import { network } from "src/network";

export const uploadFailed = () => {
  network.endpoint("api").invalidate();
};
```

A result counts for `staleAfter` milliseconds from when it completed, a pass and a failure alike. Then it goes stale on its own, and expiry never starts a request. It also ends at once when:

- the connection's status or type changes, or the source reports a gap, which is a new generation;
- the scope key changes;
- the app returns to the foreground, when the Reach has an `activity` source;
- you call `invalidate()`, because something else told you the result no longer holds.

A change of `internet.status` alone is not a new generation, so it ends nothing. Set a monitoring `interval` where that matters.

### Scope results to the signed-in account

Use this when the endpoint's answer depends on who is signed in.

```ts
import { network } from "src/network";

export const readAccountHealth = () =>
  network.endpoint("account").available.get();
```

- `scope` is an `ObservableValue<string | null>`, such as the signed-in account's id, as in Setup. The check receives the key as `scope`.
- While the key is `null`, the endpoint does not check. `check()` rejects with `SCOPE_UNAVAILABLE`. `available` is unknown with the reason `scope-unavailable`.
- A new key supersedes the old key's check and clears its history at once, whether or not anything observes the endpoint. One account's answer never speaks for another.
- No state, condition or diagnostic ever contains the key.

### Monitor while something needs the answer

Use this when a screen or a service needs the endpoint checked for as long as it runs.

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

- `monitor()` returns its own idempotent release. Every holder shares the endpoint's one `monitoring` policy. The first holder creates demand, the last release ends it, and diagnostics count the holders.
- A monitor checks only while the runtime runs, so one held while idle is dormant. With an activity source, it checks only in the foreground.
- A monitor is never a retry loop, because a failure is not a trigger. A failed endpoint stays unavailable until a trigger, an interval tick, a manual `check()` or `invalidate()` replaces the result, or until it goes stale and becomes unknown. Set an `interval` if the app must notice recovery on its own.
- A native report of no path skips automatic checks unless `whenOffline` is `attempt`. A browser hint never skips one, and a manual `check()` always runs.

| Option                 | Default                       | Means                                                                                  |
| ---------------------- | ----------------------------- | -------------------------------------------------------------------------------------- |
| `on`                   | `["start", "network-change"]` | the triggers; a list replaces the default                                              |
| `interval`             | `false`                       | also check this often, in milliseconds                                                 |
| `minInterval`          | 1,000                         | never start two automatic checks closer together; triggers inside it coalesce into one |
| `jitter`               | 0                             | delay each interval by up to this share of it, from 0 to 1                             |
| `whenOffline`          | `skip`                        | whether a native report of no path skips automatic checks                              |
| `allowWithoutActivity` | `false`                       | allow an `interval` with no activity source to pause it                                |

| Trigger          | Checks when                                                                                         |
| ---------------- | --------------------------------------------------------------------------------------------------- |
| `start`          | the first monitor is held, or the runtime starts while monitored                                    |
| `network-change` | a new generation begins                                                                             |
| `scope-change`   | the scope key changes                                                                               |
| `foreground`     | the app returns to the foreground, and once more when the read of that return finds another network |

The `foreground` trigger without an activity source throws `INVALID_CONFIGURATION` at construction. So does an `interval` without one, unless `allowWithoutActivity` is set. Read [activity sources](../reach-runtime/references/activity.md) in reach-runtime for the React Native version.

### Write a check without HTTP

Use this when the service is a socket or anything else that is not an HTTP request.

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

- A check receives `{ signal, scope }` and returns `{ verdict, response, reason? }`.
- The verdict is pass, fail or inconclusive. The response is received, not-observed or unknown.
- A check that throws is a probe error, not a failed endpoint. Catch what means "unavailable" yourself and return `fail`.

## Common Mistakes

### HIGH: Expecting observers to check

Wrong:

```ts
import { network } from "src/network";

const api = network.endpoint("api");

export const stopFollowingApi = api.available.subscribe(() => {
  console.info("api:", api.available.get().status);
});
```

Correct:

```ts
import { network } from "src/network";

const api = network.endpoint("api");

export const stopMonitoringApi = api.monitor();
export const stopFollowingApi = api.available.subscribe(() => {
  console.info("api:", api.available.get().status);
});
```

Reading `state` or `available`, subscribing, every binding hook and diagnostics send nothing, so a hundred components watching an endpoint never check it. Call `check()`, or hold `monitor()` from the code that owns the feature. Source: docs/monitoring.md#demand-not-a-scheduler.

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

The Correct version relies on `monitoring: { interval: 15_000 }` and an activity source in the definition. The timer checks in the background, ignores `minInterval`, survives every owner, and runs before the runtime starts, so each call rejects with `NOT_STARTED`. The monitor coalesces triggers, pauses in the background and stops with its last release. Source: docs/monitoring.md.

### HIGH: Treating a rejection as unavailability, or leaving it unhandled

Wrong:

```ts
import { network } from "src/network";

export const isApiDown = async () => {
  try {
    await network.endpoint("api").check();

    return false;
  } catch {
    return true;
  }
};
```

Correct:

```ts
import { ReachError } from "@priemskiyyy/reach";
import { network } from "src/network";

export const checkApiVerdict = async () => {
  try {
    const { observation } = await network.endpoint("api").check();

    return { verdict: observation.verdict, refused: null };
  } catch (error) {
    if (error instanceof ReachError) {
      return { verdict: null, refused: error.code };
    }

    throw error;
  }
};
```

A failed endpoint resolves with the verdict `fail`, and a rejection says the check could not answer, such as `SUPERSEDED` after a network change. Mapping every rejection to "API down" shows outages that never happened. A fire-and-forget `check()` without a `catch` loses why it could not answer, and a refused one becomes an unhandled rejection: `NOT_STARTED`, `SCOPE_UNAVAILABLE` or `CAPACITY_EXHAUSTED`. Source: docs/endpoints.md#check.

### HIGH: Monitoring without an activity source

Wrong:

```ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

export const network = new Reach({
  adapter: browser(),
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      staleAfter: 30_000,
      monitoring: { interval: 15_000 },
    }),
  },
});
```

Correct:

```ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

export const network = new Reach({
  adapter: browser(),
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      staleAfter: 30_000,
      monitoring: { interval: 15_000, allowWithoutActivity: true },
    }),
  },
});
```

An `interval` or `on: ["foreground"]` without `activity` throws `INVALID_CONFIGURATION` when the Reach is constructed. Pass an activity source, as in Monitor while something needs the answer, or set `allowWithoutActivity: true` for an interval that may run in the background. Source: src/utils/internal/endpoints/resolveEndpoint.ts.

### HIGH: A monitor nobody releases

Wrong:

```ts
import { network } from "src/network";

export const openStatusScreen = () => {
  network.endpoint("api").monitor();
};
```

Correct:

```ts
import { network } from "src/network";

export const openStatusScreen = () => network.endpoint("api").monitor();
```

A `monitor()` whose release nobody calls keeps demand alive after its owner is gone. Return the release from the effect, or store it with the owner. Source: src/types/EndpointHandle.ts.

### HIGH: One account's result answering for another

Wrong:

```ts
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";
import { account } from "src/session";

export const accountEndpoint = http({
  request: ({ signal }) =>
    client.account.health({ account: account.get(), signal }),
  staleAfter: 60_000,
});
```

Correct:

```ts
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";
import { account } from "src/session";

export const accountEndpoint = http({
  request: ({ signal, scope }) =>
    client.account.health({ account: scope, signal }),
  staleAfter: 60_000,
  scope: account,
});
```

A check that depends on the signed-in user, without `scope`, keeps the previous user's result after a switch. Give the endpoint the account as `scope`; a `null` key while signed out refuses checks instead of failing them. Source: docs/endpoints.md#scopes.

### MEDIUM: Expecting a passed check to guarantee the next request

`available` met means a check passed recently. The request itself still handles its own failure, and one endpoint covers one service: a healthy API says nothing about upload storage or a third party's CDN. Define another endpoint or handle each request's failure. Source: docs/endpoints.md#what-an-endpoint-cannot-tell-you.

### MEDIUM: Checks that ignore their signal

A check whose client ignores `signal` keeps running after Reach stops waiting. It holds one of `maxOutstandingChecks` (4) until it settles, and enough of them make the next check reject with `CAPACITY_EXHAUSTED`. A monitor skips instead, and its trigger is offered once more when such a check settles. `diagnostics.get().checks.detached` counts them. Pass the signal to your client. Source: docs/troubleshooting.md#why-did-capacity-become-exhausted-after-ignored-aborts.

## Completion

- Search for `.monitor()` and `.check()`. Every endpoint that must be checked has an owner that calls `check()` or holds `monitor()` and calls its release. If an endpoint has none, add one; if a timer calls `check()`, replace it with a monitoring policy.
- Every `check()` caller handles a rejection apart from a `fail` verdict. If one maps a rejection to "down" or has no `catch`, handle it as in Check once, on demand.
- Every endpoint that depends on the user has a `scope`, and every `interval` has an activity source. If not, add them; construction throws without the activity source.
- `diagnostics.get().endpoints` shows the expected `monitors` count, and `checks.detached` stays at 0. If either is off, find the unreleased monitor or the check that ignores its signal.
