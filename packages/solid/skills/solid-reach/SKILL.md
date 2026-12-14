---
name: solid-reach
description: "Use when reading Reach network state in Solid with
  @priemskiyyy/reach-solid: ReachProvider with network and start,
  useNetwork, useCondition, useEndpoint and useReach as accessors, selectors
  and isEqual, primitives that need a reactive owner, reading accessors where
  values are used, checking or monitoring endpoints from handlers and
  onMount, server rendering and hydration. Not for creating or disposing the
  Reach (reach-runtime) or writing conditions (network-conditions)."
metadata:
  purpose: "Teach Solid components to observe Reach through primitives created under a component's owner and read as accessors where values are used, instead of calling an accessor once in a component body or creating primitives where nothing disposes them."
  type: framework
  framework: solid
  library: "@priemskiyyy/reach-solid"
  library_version: "0.1.0"
sources:
  - src/index.ts
  - src/context/ReachProvider.ts
  - src/primitives/useNetwork.ts
  - src/primitives/internal/useSelectedValue.ts
  - priemskiyyy/reach:docs/solid.md
  - priemskiyyy/reach:docs/server-rendering.md
requires:
  - "@priemskiyyy/reach#reach-runtime"
  - "@priemskiyyy/reach#network-conditions"
---

# Reach in Solid

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first: this skill covers only the component side. `@priemskiyyy/reach-solid` needs Solid 1.9.15 or later. Its primitives observe only: they never start the runtime, check an endpoint or monitor one. The examples carry a `@jsxImportSource solid-js` pragma; a Solid project sets `jsxImportSource` in its tsconfig instead.

## Setup

```tsx
/** @jsxImportSource solid-js */
// src/App.tsx
import {
  ReachProvider,
  useCondition,
  useNetwork,
} from "@priemskiyyy/reach-solid";
import { Show } from "solid-js";
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

const NetworkStatus = () => {
  const type = useNetwork(network, (state) => state.connection.type);
  const offline = useCondition(disconnected, ({ status }) => status === "met");

  return (
    <>
      <Show when={offline()}>
        <p role="status">You are offline.</p>
      </Show>
      <small>{type()}</small>
    </>
  );
};

export const App = () => (
  <ReachProvider network={network} start>
    <NetworkStatus />
  </ReachProvider>
);
```

`ReachProvider` publishes a Reach to the components below and follows a new `network` prop. With `start`, it holds one runtime lease while mounted and releases only that lease on cleanup; it never disposes the Reach and starts no monitor.

## Core Patterns

### Choose the primitive

| Primitive                                      | Returns an accessor of                                       |
| ---------------------------------------------- | ------------------------------------------------------------ |
| `useNetwork()`                                 | the provider's network state, following a new `network` prop |
| `useNetwork(network, selector?, options?)`     | that Reach's network state, or a selection of it             |
| `useCondition(condition, selector?, options?)` | a condition's `{ status, reasons }`, or a selection of it    |
| `useEndpoint(endpoint, selector?, options?)`   | an endpoint handle's state, or a selection of it             |
| `useReach()`                                   | the provider's Reach as `{ state, start }`                   |

Call primitives in a component body or another primitive, under the component's owner. Each one subscribes once mounted and unsubscribes when the owner is disposed. Call the accessor where the value is used, in JSX, a memo or an effect, so Solid tracks it. With a selector, the accessor notifies only when the selection changes; `options.isEqual`, `Object.is` by default, decides. `useNetwork()` without arguments and `useReach()` throw a `ReachError` with `INVALID_CONFIGURATION` outside a provider.

### Compose your own primitive

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { useCondition } from "@priemskiyyy/reach-solid";
import { network } from "src/network";

const unmetered = network.condition({ metered: false });

const QUALITY = {
  met: "high",
  unknown: "standard",
  unmet: "standard",
} satisfies Record<ConditionStatus, "high" | "standard">;

export const useVideoQuality = () =>
  useCondition(unmetered, ({ status }) => QUALITY[status]);
```

Return accessors, never their values, so callers stay reactive. Map in the selector rather than in a second accessor, so the accessor notifies only when the decision changes.

### Check on a user action, monitor while mounted

```tsx
/** @jsxImportSource solid-js */
import { useEndpoint } from "@priemskiyyy/reach-solid";
import { createSignal, onCleanup, onMount, Show } from "solid-js";
import { network } from "src/network";

const api = network.endpoint("api");

export const ApiStatus = () => {
  const state = useEndpoint(api);
  const [problem, setProblem] = createSignal<string | null>(null);

  onMount(() => {
    onCleanup(api.monitor());
  });

  const checkNow = () => {
    setProblem(null);
    api.check().catch((error: unknown) => {
      setProblem(
        error instanceof Error ? error.message : "The check could not run.",
      );
    });
  };

  return (
    <section>
      <p>{state().checking ? "Checking the API" : `API: ${state().status}`}</p>
      <Show when={problem()}>{(message) => <p>{message()}</p>}</Show>
      <button type="button" onClick={checkNow}>
        Check now
      </button>
    </section>
  );
};
```

`onMount` never runs on the server, and the cleanup releases the monitor with the component. A failed endpoint resolves `check()` with verdict `fail`; a rejection means the check could not answer; catch it to show why.

### React to a change by subscribing

Use this when a change must trigger work, such as telling the parent the connection dropped, rather than only render a value.

```tsx
/** @jsxImportSource solid-js */
import { useCondition } from "@priemskiyyy/reach-solid";
import { onCleanup, onMount, Show } from "solid-js";
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

type ConnectionNoticeProps = { onDisconnect: () => void };

export const ConnectionNotice = (props: ConnectionNoticeProps) => {
  const isOffline = useCondition(
    disconnected,
    ({ status }) => status === "met",
  );

  onMount(() => {
    onCleanup(
      disconnected.subscribe(() => {
        if (disconnected.get().status === "met") {
          props.onDisconnect();
        }
      }),
    );
  });

  return (
    <Show when={isOffline()}>
      <p role="status">You are offline.</p>
    </Show>
  );
};
```

The primitive renders the value; the subscription acts on each later change, once per change, and `onCleanup` removes it. `subscribe` never calls the listener at once, so a reaction that also needs the value at mount runs once in `onMount`. Reading `props.onDisconnect` inside the listener, without destructuring, always finds the latest prop. Work that belongs to the whole app, such as flushing an outbox, logging or analytics, subscribes once at the entry instead (see the mistake below); refetching on reconnect is TanStack Query's job once its online manager hears Reach (`@priemskiyyy/reach-tanstack-query#tanstack-query-online`).

### Server rendering and hydration

Effects never run on the server, so the provider holds no lease there and the primitives read the same snapshots as the React binding until mounted: every fact unknown, every condition `unknown` with the reason `unobserved`, every endpoint never checked and unscoped. Hydration claims the server markup as it is.

## Common Mistakes

### HIGH: Calling the accessor once in the component body

Wrong:

```tsx
/** @jsxImportSource solid-js */
import { useNetwork } from "@priemskiyyy/reach-solid";
import { network } from "src/network";

export const ConnectionLabel = () => {
  const status = useNetwork(network, (state) => state.connection.status)();

  return <span>{status}</span>;
};
```

Correct:

```tsx
/** @jsxImportSource solid-js */
import { useNetwork } from "@priemskiyyy/reach-solid";
import { network } from "src/network";

export const ConnectionLabel = () => {
  const status = useNetwork(network, (state) => state.connection.status);

  return <span>{status()}</span>;
};
```

A Solid component body runs once, before the primitive has subscribed, so the value read there is the unknown snapshot and never changes. Source: src/primitives/internal/useSelectedValue.ts.

### HIGH: Reacting to an accessor with `createEffect`

Wrong:

```ts
import { useCondition } from "@priemskiyyy/reach-solid";
import { createEffect } from "solid-js";
import { network } from "src/network";
import { outbox } from "src/outbox";

const connected = network.condition({ connection: "connected" });

export const OutboxFlusher = () => {
  const isConnected = useCondition(connected, ({ status }) => status === "met");

  createEffect(() => {
    if (isConnected()) {
      outbox.flush();
    }
  });

  return null;
};
```

Correct:

```ts
// src/main.ts
import { network } from "src/network";
import { outbox } from "src/outbox";

const connected = network.condition({ connection: "connected" });

const flushIfConnected = () => {
  if (connected.get().status !== "met") {
    return;
  }

  outbox.flush();
};

flushIfConnected();
connected.subscribe(flushIfConnected);
```

The accessor holds the unknown snapshot until mounted, so the effect runs again on mount when the real value arrives. It also runs once per mounted copy and stops with its owner. The subscription at the entry runs once per change for the life of the app; the first call covers a condition already met when it subscribes. Source: src/primitives/internal/useSelectedValue.ts.

### HIGH: Creating primitives without an owner

A primitive called at module scope, in a store, a timer or an event handler has no owner: its subscription is never removed, and Solid warns that computations created outside a root are never disposed. Call primitives in components; outside them, read `network.state.get()` and `subscribe` (see reach-runtime). Source: src/primitives/internal/useSelectedValue.ts.

### HIGH: Monitoring or checking in the component body

`api.monitor()` called directly in the body also runs during server rendering and is never released; `api.check()` there runs on the server too. Monitor in `onMount` with `onCleanup`, and check from handlers. Source: docs/solid.md.

### HIGH: Disposing the Reach in `onCleanup`

`onCleanup(() => network.dispose())` breaks the Reach for the whole app, and `start()` after disposal throws `DISPOSED`. The provider releases its own lease; dispose only where the Reach is owned. Source: src/context/ReachProvider.ts.

### MEDIUM: Looking up endpoints through `useReach`

`useReach()()` is `{ state, start }` only, so `.endpoint("api")` fails to compile. Import the typed handle, `network.endpoint("api")`. Source: src/types/ReachNetwork.ts.

## Completion

- One `ReachProvider` (with `start`, unless the entry file starts the Reach) wraps the app; no component creates or disposes the Reach.
- Every primitive is created under a component's owner, and its accessor is called where the value is used.
- Monitors start in `onMount` with `onCleanup`; checks run from handlers.
