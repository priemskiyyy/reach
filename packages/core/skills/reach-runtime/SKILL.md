---
name: reach-runtime
description: "Use when setting up network monitoring with @priemskiyyy/reach:
  creating the one Reach, starting and stopping it, reading what the network
  looks like and how sure Reach is about it, reacting to network changes
  outside components, refreshing on demand, telling it when the app is in the
  foreground, running it during server rendering, building a diagnostics
  panel, and handling its errors. Not for deciding what a feature does on a
  given network (network-conditions) or checking your own API
  (endpoint-checks)."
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

A `Reach` is one application-owned model of network evidence over one adapter: what the source reported, on what basis and how long ago. The application creates it once, holds a lease while it needs the source, and disposes it when the application ends. Components, hooks, conditions and services only observe it. Observing never opens a source or sends a request.

## Rules

- Create one Reach at module scope, and start it once in the entry file or through a binding provider with `start` (see Hold a lease while you need the source).
- Read `network.state.get()` at the moment you decide, and subscribe to act on a change; never copy or poll the state (see React to changes outside components).
- A fact without current evidence is unknown, never `false`; decide with a condition (see Read the state and its evidence).
- Release a lease to stop for a while; dispose only when the app, a test or a server request ends (see Dispose only when the application ends).
- Start the shared Reach on the client only (see Start Reach on the client only).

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

Construction validates the options and does nothing else: it opens no source, arms no timer and reads no clock. Two kinds of option throw a `ReachError` with `INVALID_CONFIGURATION` here, and nowhere later:

- a duration that is not a positive whole number of milliseconds;
- a monitoring policy that its activity source cannot honor.

Create one Reach per application, at module scope. Pick the adapter for the platform:

- `browser()` on the web;
- `netInfo()` or `expoNetwork()` in React Native;
- `createMockNetwork().adapter` in tests.

| Option                 | Meaning                                                                         |
| ---------------------- | ------------------------------------------------------------------------------- |
| `adapter`              | The one network source                                                          |
| `endpoints`            | Named checks; each name becomes the only valid argument of `network.endpoint()` |
| `activity`             | An observable saying whether the app is in the foreground                       |
| `timeouts`             | `open` and `refresh` in milliseconds, 10,000 each by default                    |
| `maxOutstandingChecks` | Checks that may physically run at once, 4 by default                            |
| `clock`                | A `ReachClock`; tests pass `createTestClock()` from `@priemskiyyy/reach/mock`   |

## Core Patterns

### Hold a lease while you need the source

Use this when code owns the network for a while, such as a screen or a whole app.

```ts
import { network } from "src/network";

export const startNetwork = () => network.start().release;
```

- `start()` returns a `RuntimeLease`. The first lease opens the source and the last release closes it. Concurrent owners share one session, and `release()` is idempotent and ends only its own hold.
- `ready` resolves once the source is adopted, which says nothing about connectivity. It rejects in three cases:
  - opening fails: `SOURCE_ERROR` or `SOURCE_TIMEOUT`;
  - this lease is released first: `RELEASED`;
  - the Reach is disposed: `DISPOSED`.
- Reach marks `ready` as handled, so a lease nobody awaits never raises an unhandled rejection. A failed opening also shows in `network.status` as `{ state: "error", error }`, and it is not retried on a timer: the next `start()` or `refresh()` tries again.
- An application that needs the network for its whole life starts once in its entry file and never releases. A binding's provider with `start` holds one lease while mounted.

### Read the state and its evidence

Use this when code needs a fact and how sure Reach is about it.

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

- `state.get()` returns one frozen snapshot that keeps its identity until something meaningful changes.
- A fact without current evidence is `unknown` or `null`, never `false`: `cost.metered === null` is not "unmetered". To decide from facts, write a condition (network-conditions) instead of comparing fields by hand.
- `state.generation` grows when the connection's status or type changes, and when the source reports a gap or an error. A new generation ends every endpoint result from before. `state.revision` grows with every meaningful change. Neither identifies a network.
- `network.capabilities.get()` says what the opened source can observe, one entry per fact, or `null` while no session is adopted. Use it to tell "unknown right now" from "never on this platform": on the web, `internet.status` and `cost.metered` are unsupported, and with Expo Network every cost fact is.

Each fact's evidence has a status, and every status but `current` carries a `reason`:

- `current`: the source reported it, and `basis` says what kind of evidence it is.
- `unknown`: the source could not tell.
- `unsupported`: the source can never observe it.
- `stale`: observation stopped or was interrupted after the last value.
- `error`: the source failed.

The bases are different kinds of evidence, not ranks: a browser hint is never internet, and a provider's reachability is its own report, not a verification.

| Basis                  | Comes from                        |
| ---------------------- | --------------------------------- |
| `browser-hint`         | a browser's hint                  |
| `provider-report`      | a provider's own answer           |
| `native-path`          | the operating system's path       |
| `native-validation`    | the operating system's validation |
| `native-metering`      | the operating system's metering   |
| `native-expense`       | the operating system's expense    |
| `user-data-preference` | the user's data settings          |
| `custom`               | anything else                     |

Common reasons:

- `unobserved`: nothing has been reported yet.
- `unsupported`: the source can never observe the fact.
- `source-ambiguous`: the source's answer could mean more than one thing.
- `source-unavailable`: the host has no source, as on a server.
- `observation-gap`: the source may have missed changes, so the old value went stale.

### React to changes outside components

Use this when a service, a store or the entry file must act on a change.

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

- Every observable in Reach is an `ObservableValue`:
  - the Reach's `state`, `status` and `capabilities`;
  - its `native` and `diagnostics`;
  - every condition and every endpoint's `state`.
- `get()` reads the current value. `subscribe(listener)` calls the listener with no arguments on each later change and returns the unsubscribe function. It does not replay, so read `get()` once when you subscribe.
- Listeners run after every store of one change is installed, so a listener that reads another observable sees the same change.
- A listener that throws never stops delivery to the others. Its error is rethrown asynchronously, where your error reporter sees it. The error is also counted in diagnostics when the listener was on the Reach's state, status, capabilities or native object, on one of its `network.condition()` conditions, or on an endpoint.

In components, use the binding's hooks instead: react-reach, vue-reach, solid-reach or svelte-reach.

### Refresh when you need a fresh read

Use this when a decision cannot wait for the source's next report.

```ts
import { network } from "src/network";

export const confirmNetwork = async () => {
  const { status, state } = await network.refresh();

  return { status, connection: state.connection.status };
};
```

- `refresh()` asks the source to read again, shared among concurrent callers. It never checks an endpoint.
- It resolves with a status:
  - `updated` or `unchanged`;
  - `superseded`, when a newer report that says something else won;
  - `unsupported`, when the source cannot refresh.
- It waits up to `timeouts.refresh`, and a caller can abort its own wait with `refresh({ signal })`. It rejects with `NOT_STARTED` while no lease holds the runtime.
- A refresh that fails or times out marks every fact the source supports as `error` until the next good report, unless a newer report arrived while it ran.

### Tell the runtime when the app is in the foreground

Use this when endpoints are monitored, or when a return to the app must not trust old results.

```ts
import { Reach } from "@priemskiyyy/reach";
import type { Activity, ObservableValue } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

const pageActivity = {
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
  activity: pageActivity,
});
```

- With `activity`, automatic endpoint checks run only in the foreground.
- A return to the foreground counts as a gap: the generation advances, every older endpoint result ends, the source is read again, and endpoints monitored with the `foreground` trigger check once, and once more when that read finds another network.

Read [activity sources](references/activity.md) before passing one: it has the React Native `AppState` version and the mistakes a source must avoid.

### Dispose only when the application ends

Use this when the owner of the Reach ends: the app, a test or a server request.

```ts
import { network } from "src/network";

export const shutDown = () => {
  network.dispose();
};
```

- Disposal is terminal. It releases every lease, supersedes every check, rejects every pending wait with `DISPOSED`, runs every cleanup even when one throws, and ignores late callbacks.
- `start()` after `dispose()` throws `DISPOSED`; create a new Reach instead.
- `state.get()` still returns the last snapshot, with every current fact stale.
- Dispose in tests, on hot module replacement and at the end of a server request. To stop observing for a while, release a lease instead.

### Start Reach on the client only

Use this when the app renders on a server.

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

export const network = new Reach({ adapter: browser() });

if (typeof window !== "undefined") {
  network.start();
}
```

- A server cannot know the client's network. The browser adapter is unavailable without a `window`, so a Reach started there runs with every fact `unsupported` for the reason `source-unavailable`, and nothing throws.
- The binding hooks need no started Reach on the server. Given the module's Reach, never started there, they render deterministic unknown snapshots on the server and in the hydrating render.
- A provider with `start` takes its lease only in an effect, so it never starts on the server.
- Never hydrate a Reach from a stored snapshot: a stored endpoint success is history, not evidence about the client's network now.

## Common Mistakes

### CRITICAL: One started Reach shared by server requests

Wrong:

```ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

export const network = new Reach({ adapter: browser() });

network.start();
```

Correct:

```ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

export const network = new Reach({ adapter: browser() });

if (typeof window !== "undefined") {
  network.start();
}
```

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

A value copied at startup is the unknown snapshot every Reach begins with, and stays wrong; polling misses changes between ticks and runs forever. `get()` is always current, so read it at the moment of the decision, and subscribe only to act on a change. The subscription runs once per change until you call the function it returned, and a condition keeps the `unknown` that a Boolean throws away. Source: src/types/ObservableValue.ts, docs/mental-model.md.

### HIGH: Expecting the listener to receive the value, or to replay

Wrong:

```ts
import type { ConnectionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

export const followConnection = (show: (status: ConnectionStatus) => void) =>
  network.state.subscribe(() => {
    show(network.state.get().connection.status);
  });
```

Correct:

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

`subscribe` never calls the listener with the current value, so the first version shows nothing until the next change. The listener also takes no arguments: `subscribe((state) => …)` fails to compile, so read `get()` inside it. Source: src/types/ObservableValue.ts.

### HIGH: Never starting the runtime

Wrong:

```ts
// src/main.ts
import { network } from "src/network";

console.info(network.state.get().connection.status);
```

Correct:

```ts
// src/main.ts
import { network } from "src/network";

network.start();
```

Reading, subscribing, conditions and every binding hook observe only. Without a lease, `state` stays the unknown snapshot and no monitor checks. `refresh()` and endpoint `check()` reject with `NOT_STARTED`. Start in the entry file, or render the binding's provider with `start`. Source: docs/lifecycle.md.

### HIGH: Treating `lease.ready` or `status` as connectivity

Wrong:

```ts
import { network } from "src/network";

export const isOnline = () => network.status.get().state === "running";
```

Correct:

```ts
import { network } from "src/network";

const connected = network.condition({ connection: "connected" });

export const readConnection = () => connected.get().status;
```

`ready` and `{ state: "running" }` say the source is adopted, never that anything is reachable; a device with no network still opens its source and runs. Read facts or conditions for connectivity. Source: src/types/RuntimeLease.ts, src/types/RuntimeStatus.ts.

### HIGH: Disposing to stop for a while

Wrong:

```ts
import { network } from "src/network";

export const pauseNetwork = () => {
  network.dispose();
};
```

Correct:

```ts
import { network } from "src/network";

export const holdNetwork = () => network.start().release;
```

`dispose()` cannot be undone, and a component cleanup that disposes breaks the Reach for the whole app, because React Strict Mode runs that cleanup on mount. Release the lease instead; the source closes when the last lease goes. Source: docs/lifecycle.md#disposal.

### HIGH: Creating a Reach per component or per call

Wrong:

```ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

export const readConnection = () =>
  new Reach({ adapter: browser() }).state.get().connection.status;
```

Correct:

```ts
import { network } from "src/network";

export const readConnection = () => network.state.get().connection.status;
```

A Reach created in a component body, a hook or a request helper opens its own session, owns its own endpoint results and is never shared or disposed. Create it once at module scope and import it. Source: docs/getting-started.md#create-the-reach.

### MEDIUM: Reading `null` cost facts as false

`!state.cost.metered` is `true` for `null`, so code that means "unmetered" runs on every platform that cannot tell. Compare with `=== false`, or use `network.condition({ metered: false })` and decide on `unknown`. Source: src/types/NetworkState.ts.

### MEDIUM: Configuring the SDK through `network.native`

The native object is borrowed from the application. Configuring it or removing listeners through it breaks the adapter's assumptions; keep your own reference to the SDK for its own features. Source: docs/native-access.md.

## Errors

Every error Reach creates is a `ReachError` with a `code`, and what an adapter or a check threw stays on `cause`. A throwing listener or cleanup is not wrapped: its own error is rethrown asynchronously. Only misconfiguration and use after disposal throw synchronously. Everything else rejects a promise or lands in state. An offline device is state, never an error.

Read [error codes](references/errors.md) for what raises each code.

## Completion

- Search the code for `new Reach(`. It appears once, at module scope, beside one `start()` in the entry file or a provider with `start`, and `dispose()` runs only where its owner ends. If not, move the Reach to one module and remove the other copies.
- After `ready` resolves, `network.status.get().state` is `running`. If it is `error`, look up its `error` code in [error codes](references/errors.md).
- Every `subscribe(` outside components has an owner that keeps and calls the unsubscribe function. If one has none, store it with the owner or move the reaction to the entry file.
- Search for `!` before a fact, `=== "met"` and `!== "unmet"`. No code turns `null` or `unknown` into `false`; if one does, decide with a condition and map all three statuses.

## References

- Read [activity sources](references/activity.md) before passing `activity`, on the web or in React Native.
- Read [native access](references/native.md) before reading a provider detail that Reach does not model.
- Read [error codes](references/errors.md) when handling a rejected promise or a thrown `ReachError`.
- Read [diagnostics](references/diagnostics.md) before building a status panel, logging runtime events or sending breadcrumbs to an error reporter.
