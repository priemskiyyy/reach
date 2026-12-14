---
name: reach-runtime
description: "Use when creating, starting or disposing a Reach network runtime
  (@priemskiyyy/reach): new Reach({ adapter, endpoints, activity, timeouts,
  maxOutstandingChecks }), start() leases, lease.ready and release, refresh,
  dispose, network.status, reading network.state facts with their evidence
  and capabilities, subscribing to state outside components instead of
  polling or copying it, an activity source for the foreground, Reach on a
  server or during hydration, network.native, diagnostics, and ReachError
  codes. Not for deciding with conditions (network-conditions) or checking
  endpoints (endpoint-checks)."
metadata:
  purpose: "Teach the ownership of one Reach: who creates, starts, releases and disposes it, what its state and evidence mean, and how code outside components observes it through subscriptions instead of polling or copying values."
  type: core
  library: "@priemskiyyy/reach"
  library_version: "0.1.0"
sources:
  - src/utils/Reach.ts
  - src/types/ReachOptions.ts
  - src/types/NetworkState.ts
  - src/types/Evidence.ts
  - src/types/RuntimeStatus.ts
  - src/types/ReachErrorCode.ts
  - priemskiyyy/reach:docs/lifecycle.md
  - priemskiyyy/reach:docs/mental-model.md
  - priemskiyyy/reach:docs/server-rendering.md
  - priemskiyyy/reach:docs/native-access.md
  - priemskiyyy/reach:docs/diagnostics.md
  - priemskiyyy/reach:docs/react-native.md
requires: []
---

# The Reach runtime

A `Reach` is one application-owned model of network evidence over one adapter: what the source reported, on what basis and how long ago. The application creates it once, holds a lease while it needs the source, and disposes it when the application ends. Components, hooks, conditions and services only observe it; observing never opens a source or sends a request.

## Setup

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { http } from "@priemskiyyy/reach-http";
import { client } from "src/client";

export const network = new Reach({
  adapter: browser(),
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      test: ({ status }) => status === "ready",
      staleAfter: 30_000,
    }),
  },
});
```

```ts
// src/main.ts
import { network } from "src/network";

network.start().ready.catch((error: unknown) => {
  console.warn("The network source did not open", error);
});
```

Construction validates the options and does nothing else: it opens no source, arms no timer and reads no clock. A duration that is not a positive whole number of milliseconds, or a monitoring policy its activity source cannot honor, throws a `ReachError` with `INVALID_CONFIGURATION` here and nowhere later. Create one Reach per application, at module scope; pick the adapter for the platform (`browser()`, `netInfo()`, `expoNetwork()`, or `createMockNetwork().adapter` in tests).

| Option                 | Meaning                                                                         |
| ---------------------- | ------------------------------------------------------------------------------- |
| `adapter`              | The one network source                                                          |
| `endpoints`            | Named checks; each name becomes the only valid argument of `network.endpoint()` |
| `activity`             | An `ObservableValue<Activity>` saying whether the app is in the foreground      |
| `timeouts`             | `{ open, refresh }` in milliseconds, 10,000 each by default                     |
| `maxOutstandingChecks` | Checks that may physically run at once, 4 by default                            |
| `clock`                | A `ReachClock`; tests pass `createTestClock()` from `@priemskiyyy/reach/mock`   |

## Core Patterns

### Hold a lease while you need the source

```ts
import { network } from "src/network";

export const startNetwork = () => network.start().release;
```

`start()` returns a `RuntimeLease`. The first lease opens the source and the last release closes it; concurrent owners share one session, and `release()` is idempotent and ends only its own hold. `ready` resolves once the source is adopted, which says nothing about connectivity. It rejects with `SOURCE_ERROR` or `SOURCE_TIMEOUT` when opening fails, `RELEASED` when this lease is released first, and `DISPOSED` after disposal. Reach marks `ready` as handled, so a lease nobody awaits never raises an unhandled rejection, and a failed opening also shows in `network.status` as `{ state: "error", error }`. A failed opening is not retried on a timer: the next `start()` or `refresh()` tries again.

An application that needs the network for its whole life starts once in its entry file and never releases. A provider from a binding with `start` holds one lease while mounted.

### Read the state and its evidence

```ts
import { network } from "src/network";

export const describeInternet = () => {
  const { internet, evidence } = network.state.get();
  const internetEvidence = evidence["internet.status"];

  if (internetEvidence.status !== "current") {
    return `internet is not known: ${internetEvidence.reason}`;
  }

  return `internet is ${internet.status}, from ${internetEvidence.basis}`;
};

const { connection, cost } = network.state.get();

console.info(connection.status, connection.type, cost.metered);
```

`state.get()` returns one frozen snapshot that keeps its identity until something meaningful changes. A fact without current evidence is `unknown` or `null`, never `false`: `cost.metered === null` is not "unmetered". Each fact's evidence is `current` with a `basis` (`browser-hint`, `provider-report`, `native-path`, `native-validation`, `native-metering`, `native-expense`, `user-data-preference` or `custom`), or `unknown`, `unsupported`, `stale` or `error` with a `reason` such as `unobserved`, `unsupported`, `source-ambiguous`, `source-unavailable` or `observation-gap`. The bases are different kinds of evidence, not ranks: a browser hint is never internet, and a provider's reachability is its own report, not a verification.

`network.capabilities.get()` says what the opened source can observe, one entry per fact, or `null` while no session is adopted. Use it to tell "unknown right now" from "never on this platform": on the web `internet.status` and `cost.metered` are unsupported, and with Expo Network every cost fact is. To decide something from facts, write a condition (network-conditions) instead of comparing fields by hand.

`state.generation` grows when the connection's status or type changes and when the source reports a gap or an error; a new generation ends every endpoint result from before. `state.revision` grows with every meaningful change. Neither identifies a network.

### Observe outside components with subscriptions

```ts
import type { ConnectionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

export const followConnection = (show: (status: ConnectionStatus) => void) => {
  show(network.state.get().connection.status);

  return network.state.subscribe(() => {
    show(network.state.get().connection.status);
  });
};
```

Every observable in Reach (`state`, `status`, `capabilities`, `native`, `diagnostics`, every condition and every endpoint's `state`) is an `ObservableValue`: `get()` reads the current value, and `subscribe(listener)` calls the listener with no arguments on each later change and returns the unsubscribe function. It does not replay, so read `get()` once when you subscribe. Listeners run after every store of one change is installed, so a listener that reads another observable sees the same change. A listener that throws never stops delivery to the others: its error is rethrown asynchronously, where your error reporter sees it, and for the Reach's own `state`, `status`, `capabilities`, `native`, `network.condition()` conditions and endpoints it is also counted in diagnostics. In components, use the binding's hooks instead (react-reach, vue-reach, solid-reach, svelte-reach).

### Refresh when you need a fresh read

```ts
import { network } from "src/network";

export const confirmNetwork = async () => {
  const { status, state } = await network.refresh();

  return { status, connection: state.connection.status };
};
```

`refresh()` asks the source to read again, shared among concurrent callers, and resolves with `updated`, `unchanged`, `superseded` (a newer report won) or `unsupported` (the source cannot refresh). It never checks an endpoint. It waits `timeouts.refresh` and a caller can abort its own wait with `refresh({ signal })`. It rejects with `NOT_STARTED` while no lease holds the runtime. A refresh that fails or times out marks every fact the source supports as `error` until the next good report, unless a newer report arrived while it ran.

### Tell the runtime when the app is in the foreground

Pass `activity` so automatic endpoint checks run only in the foreground and a return to the foreground counts as a gap: the generation advances, every older endpoint result ends, the source is read again, and endpoints monitored with the `foreground` trigger check once. Read [activity sources](references/activity.md) before passing one: it has the web visibility and React Native `AppState` versions.

### Dispose only when the application ends

```ts
import { network } from "src/network";

export const shutDown = () => {
  network.dispose();
};
```

Disposal is terminal. It releases every lease, supersedes every check, rejects every pending wait with `DISPOSED`, runs every cleanup even when one throws, and ignores late callbacks. `start()` after `dispose()` throws `DISPOSED`; create a new Reach instead. `state.get()` still returns the last snapshot, with every current fact stale. Dispose in tests, on hot module replacement and at the end of a server request; release a lease, not the Reach, to stop observing for a while.

### Reach on a server and during hydration

A server cannot know the client's network. The browser adapter is unavailable without a `window`, so a Reach started there runs with every fact `unsupported` for the reason `source-unavailable`, and nothing throws. The binding hooks need no started Reach on the server: given the module's Reach, never started there, they render deterministic unknown snapshots on the server and in the hydrating render. Start the shared Reach on the client only:

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

export const network = new Reach({ adapter: browser() });

if (typeof window !== "undefined") {
  network.start();
}
```

A provider with `start` only takes its lease in an effect, so it never starts on the server. Never hydrate a Reach from a stored snapshot: a stored endpoint success is history, not evidence about the client's network now.

### Reach the provider's own object when Reach does not model a field

`network.native` is the adapter's own object for the current session, or `null` before one opens: `{ connection }` for the browser, and the module you passed for NetInfo and Expo Network. A value read through it has no basis, freshness or generation, and a new session can replace it, so subscribe to `network.native` rather than caching it. Never configure the SDK or remove listeners through it.

## Common Mistakes

### CRITICAL: One started Reach shared by server requests

A module-level Reach started on a server is shared by every user of that process. Start it on the client only, and create one per request if a server render must read a source of its own: the hooks render unknown snapshots from a Reach that never started. Source: docs/server-rendering.md.

### HIGH: Copying the state once, or polling it

Wrong:

```ts
import { network } from "src/network";

let online = network.state.get().internet.status === "online";

setInterval(() => {
  online = network.state.get().internet.status === "online";
}, 1_000);
```

Correct:

```ts
import { network } from "src/network";

const internet = network.condition({ internet: "online" });

export const readInternet = () => internet.get().status;

export const stopLogging = internet.subscribe(() => {
  console.info("internet:", internet.get().status);
});
```

A value copied at startup is the unknown snapshot every Reach begins with, and stays wrong. Polling misses changes between ticks and runs forever. `get()` is always current, so read it at the moment of the decision instead of keeping a copy; subscribe only to act on a change, and the subscription runs once per change until you call the function it returned. A Boolean also throws away `unknown`: decide with a condition instead. Source: src/types/ObservableValue.ts, docs/mental-model.md.

### HIGH: Expecting the listener to receive the value, or to replay

`subscribe((state) => …)` fails to compile: the listener takes no arguments. Read `get()` inside it, and once at subscription time, because `subscribe` never calls the listener with the current value. Source: src/types/ObservableValue.ts.

### HIGH: Never starting the runtime

Reading, subscribing, conditions and every binding hook observe only. Without a lease, `state` stays the unknown snapshot, `refresh()` and endpoint `check()` reject with `NOT_STARTED`, and no monitor checks. Start in the entry file, or render the binding's provider with `start`. Source: docs/lifecycle.md.

### HIGH: Treating `lease.ready` or `status` as connectivity

`ready` and `{ state: "running" }` say the source is adopted, never that anything is reachable. A device with no network still opens its source and runs. Read facts or conditions for connectivity. Source: src/types/RuntimeLease.ts, src/types/RuntimeStatus.ts.

### HIGH: Disposing to stop for a while

`dispose()` cannot be undone, and a component cleanup that disposes breaks the Reach for the whole app (React Strict Mode runs that cleanup on mount). Release the lease instead; the source closes when the last lease goes. Source: docs/lifecycle.md#disposal.

### HIGH: Creating a Reach per component or per call

A Reach created in a component body, a hook or a request helper opens its own session, owns its own endpoint results and is never shared or disposed. Create it once at module scope and import it. Source: docs/getting-started.md#create-the-reach.

### MEDIUM: Reading `null` cost facts as false

`!state.cost.metered` is `true` for `null`, so code that means "unmetered" runs on every platform that cannot tell. Compare with `=== false`, or use `network.condition({ metered: false })` and decide on `unknown`. Source: src/types/NetworkState.ts.

### MEDIUM: Configuring the SDK through `network.native`

The native object is borrowed from the application. Configuring it or removing listeners through it breaks the adapter's assumptions; keep your own reference to the SDK for its own features. Source: docs/native-access.md.

## Errors

Every error Reach creates is a `ReachError` with a `code`; what an adapter or a check threw stays on `cause`. A throwing listener or cleanup is not wrapped: its own error is rethrown asynchronously. Only misconfiguration and use after disposal throw synchronously; everything else rejects a promise or lands in state. An offline device is state, never an error.

| Code                                                     | Raised when                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `INVALID_CONFIGURATION`                                  | invalid options at construction, an undefined endpoint name, a binding hook outside its provider             |
| `NOT_STARTED`                                            | `refresh()` or `check()` without a lease                                                                     |
| `DISPOSED`                                               | `start()` or `monitor()` after `dispose()` (thrown), and `refresh()`, `check()` or a pending wait (rejected) |
| `RELEASED`                                               | a lease released before its source was ready                                                                 |
| `ABORTED`                                                | the caller's own signal aborted its wait                                                                     |
| `SUPERSEDED`                                             | the session, network or scope changed under an operation                                                     |
| `SOURCE_ERROR`                                           | the adapter failed to open or refresh                                                                        |
| `SOURCE_TIMEOUT`                                         | opening or refreshing took longer than its timeout                                                           |
| `SCOPE_UNAVAILABLE`, `PROBE_ERROR`, `CAPACITY_EXHAUSTED` | endpoint checks; see endpoint-checks                                                                         |
| `EVALUATION_ERROR`                                       | a custom condition's evaluator or source threw; see network-conditions                                       |

## Completion

- One Reach exists, created at module scope, started once in the entry file or by a provider with `start`, and disposed only at the end of its owner (the app, a test, a request).
- `network.status.get().state` is `running` after `ready` resolves; `error` carries the opening failure.
- Code outside components reads `get()` and subscribes, and every subscription has an owner that unsubscribes.
- No code turns `null` or `unknown` into `false`; decisions go through conditions.

## References

- Read [activity sources](references/activity.md) before passing `activity`, on the web or in React Native.
- Read [diagnostics](references/diagnostics.md) before building a status panel, logging runtime events or sending breadcrumbs to an error reporter.
