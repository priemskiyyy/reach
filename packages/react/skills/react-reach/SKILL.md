---
name: react-reach
description: "Use when reading Reach network state in React or React Native
  with @priemskiyyy/reach-react: ReachProvider with network and start,
  useNetwork with and without a selector, useCondition, useEndpoint,
  useReach, selector isEqual options, checking or monitoring endpoints from
  effects and event handlers, Strict Mode, server rendering and hydration,
  and testing components over a mock Reach. Not for creating or disposing
  the Reach (reach-runtime) or writing conditions (network-conditions)."
metadata:
  purpose: "Teach React components to observe Reach through the hooks, which subscribe tear-free and re-render only for what they select, while starting, checking, monitoring and disposing stay in effects, handlers and the module that owns the Reach."
  type: framework
  framework: react
  library: "@priemskiyyy/reach-react"
  library_version: "0.1.0"
sources:
  - src/index.ts
  - src/context/ReachProvider.tsx
  - src/hooks/useNetwork.ts
  - src/hooks/useCondition.ts
  - src/hooks/useEndpoint.ts
  - src/hooks/internal/useSelectedValue.ts
  - src/constants/serverSnapshots.ts
  - priemskiyyy/reach:docs/react.md
  - priemskiyyy/reach:docs/server-rendering.md
requires:
  - "@priemskiyyy/reach#reach-runtime"
  - "@priemskiyyy/reach#network-conditions"
---

# Reach in React and React Native

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first: this skill covers only the component side. The Reach and its conditions are created at module scope; the hooks observe them and never start the runtime, check an endpoint or monitor one. The package needs React 19.2 or later.

## Setup

```tsx
// src/App.tsx
import {
  ReachProvider,
  useCondition,
  useNetwork,
} from "@priemskiyyy/reach-react";
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

const OfflineBanner = () => {
  const isOffline = useCondition(
    disconnected,
    ({ status }) => status === "met",
  );

  return isOffline ? <p role="status">You are offline.</p> : null;
};

const ConnectionType = () => {
  const type = useNetwork(network, (state) => state.connection.type);

  return <small>{type}</small>;
};

export const App = () => (
  <ReachProvider network={network} start>
    <OfflineBanner />
    <ConnectionType />
  </ReachProvider>
);
```

`ReachProvider` publishes a Reach to the tree. With `start`, it holds one runtime lease while mounted and releases only that lease on unmount; it never disposes the Reach and starts no monitor. Leave `start` off when the entry file already starts the Reach.

## Core Patterns

### Choose the hook

| Hook                                           | Reads                                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `useNetwork()`                                 | the provider's network state                                                       |
| `useNetwork(network, selector?, options?)`     | a Reach's network state, or a selection of it                                      |
| `useCondition(condition, selector?, options?)` | a condition's `{ status, reasons }`, or a selection of it                          |
| `useEndpoint(endpoint, selector?, options?)`   | an endpoint handle's state, or a selection of it                                   |
| `useReach()`                                   | the provider's Reach as `{ state, start }`, for `useNetwork(useReach(), selector)` |

Hooks read through `useSyncExternalStore`: they subscribe while mounted, never tear, and re-render only when what they return changes. With a selector, `options.isEqual` (`Object.is` by default) decides whether a new selection is a change. `useNetwork()` without arguments and `useReach()` throw a `ReachError` with `INVALID_CONFIGURATION` outside a provider; the other hooks take what they read as an argument.

### Decide in render from a condition

```tsx
import type { ConditionStatus } from "@priemskiyyy/reach";
import { useCondition } from "@priemskiyyy/reach-react";
import { network } from "src/network";

const unmetered = network.condition({ metered: false });

const QUALITY = {
  met: "high",
  unknown: "standard",
  unmet: "standard",
} satisfies Record<ConditionStatus, "high" | "standard">;

export const VideoQuality = () => {
  const quality = useCondition(unmetered, ({ status }) => QUALITY[status]);

  return <span>{quality}</span>;
};
```

Create conditions once at module scope (or in a module of conditions) and pass them in. The selector maps all three statuses, and the component re-renders only when the decision changes.

### Check on a user action, monitor in an effect

```tsx
import { useEndpoint } from "@priemskiyyy/reach-react";
import { useEffect, useState } from "react";
import { network } from "src/network";

const api = network.endpoint("api");

export const ApiStatus = () => {
  const { status, checking, lastObservation } = useEndpoint(api);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => api.monitor(), []);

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
      <p>{checking ? "Checking the API" : `API: ${status}`}</p>
      {lastObservation === null ? null : (
        <p>Last answer: {lastObservation.verdict}</p>
      )}
      {problem === null ? null : <p>{problem}</p>}
      <button type="button" onClick={checkNow}>
        Check now
      </button>
    </section>
  );
};
```

`monitor()` returns its own release, so returning it from the effect releases it on unmount. Several mounted monitors share the endpoint's one policy. A failed endpoint resolves `check()` with verdict `fail` and shows in `status`; a rejection means the check could not answer; catch it to show why.

### React to a change by subscribing

Use this when a change must trigger work, such as flushing an outbox or telling the user the connection dropped, rather than only render a value.

```tsx
import { useCondition } from "@priemskiyyy/reach-react";
import { useEffect, useEffectEvent } from "react";
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

type ConnectionNoticeProps = { onDisconnect: () => void };

export const ConnectionNotice = ({ onDisconnect }: ConnectionNoticeProps) => {
  const isOffline = useCondition(
    disconnected,
    ({ status }) => status === "met",
  );

  const handleChange = useEffectEvent(() => {
    if (disconnected.get().status === "met") {
      onDisconnect();
    }
  });

  useEffect(() => disconnected.subscribe(handleChange), []);

  return isOffline ? <p role="status">You are offline.</p> : null;
};
```

The hook renders the value; the subscription acts on each later change, once per change, and the effect returns the unsubscribe function. `subscribe` never calls the listener at once, so a reaction that also needs the value at mount calls `handleChange()` once in the effect. `useEffectEvent` lets the listener read the latest props without subscribing again. Work that belongs to the whole app, such as flushing an outbox, logging or analytics, subscribes once at the entry instead (see the mistake below), and Reach and its integrations already cover two reactions: the monitor's `network-change` trigger checks an endpoint again after a network change (endpoint-checks), and TanStack Query refetches on reconnect once its online manager hears Reach (`@priemskiyyy/reach-tanstack-query#tanstack-query-online`).

### Server rendering and hydration

On the server and in the hydrating render, the hooks return deterministic snapshots: `useNetwork` the unknown network state, `useCondition` `unknown` with the reason `unobserved`, and `useEndpoint` `unknown`, never checked and unscoped. Server and client markup match, and the client renders the real state after hydration. The server needs no started Reach for this: pass the module's Reach, which starts only on the client, and never start a shared one there (see reach-runtime).

### Test a component

```tsx
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork, observed } from "@priemskiyyy/reach/mock";
import { ReachProvider, useNetwork } from "@priemskiyyy/reach-react";
import { act, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";

const Status = () => <p>{useNetwork().connection.status}</p>;

test("the status follows the source", () => {
  const mock = createMockNetwork();
  const network = new Reach({ adapter: mock.adapter });

  const { unmount } = render(
    <ReachProvider network={network} start>
      <Status />
    </ReachProvider>,
  );

  act(() => {
    mock.emit({
      connection: { status: observed("disconnected", "native-path") },
    });
  });

  expect(screen.getByText("disconnected")).toBeDefined();

  unmount();
  network.dispose();
});
```

Drive a real Reach over the mock network and emit inside `act`; never mock the hooks. See `@priemskiyyy/reach#test-network` for the mock endpoint and test clock.

## Common Mistakes

### HIGH: Mirroring Reach into state

Wrong:

```tsx
import { useEffect, useState } from "react";
import { network } from "src/network";

export const ConnectionLabel = () => {
  const [status, setStatus] = useState(network.state.get().connection.status);

  useEffect(
    () =>
      network.state.subscribe(() => {
        setStatus(network.state.get().connection.status);
      }),
    [],
  );

  return <span>{status}</span>;
};
```

Correct:

```tsx
import { useNetwork } from "@priemskiyyy/reach-react";
import { network } from "src/network";

export const ConnectionLabel = () => {
  const status = useNetwork(network, (state) => state.connection.status);

  return <span>{status}</span>;
};
```

The copy misses changes between render and the effect, tears in concurrent rendering, and its first client render can differ from the server markup, a hydration mismatch. Source: src/hooks/internal/useSelectedValue.ts.

### HIGH: Reacting to a hook's value with `useEffect`

Wrong:

```tsx
import { useCondition } from "@priemskiyyy/reach-react";
import { useEffect } from "react";
import { network } from "src/network";
import { outbox } from "src/outbox";

const connected = network.condition({ connection: "connected" });

export const OutboxFlusher = () => {
  const { status } = useCondition(connected);

  useEffect(() => {
    if (status === "met") {
      outbox.flush();
    }
  }, [status]);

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

The effect acts a render and a commit late, fires on mount, misses a drop and a recovery that both happen between two renders, runs once per mounted copy, and stops when the component unmounts. The subscription at the entry runs once per change for the life of the app; the first call covers a condition already met when it subscribes. Source: packages/core/src/types/ObservableValue.ts.

### HIGH: Checking or monitoring during render

`api.check()` or `api.monitor()` in a component body runs on every render, twice in Strict Mode, and on the server; a monitor taken in render is never released. Check in an event handler, monitor in an effect that returns the release. Source: docs/react.md#side-effects-stay-yours.

### HIGH: Disposing the Reach in an effect cleanup

`useEffect(() => () => network.dispose(), [])` breaks the Reach for good: Strict Mode runs the cleanup right after mount, and `start()` after disposal throws `DISPOSED`. Let the provider hold the lease; dispose only where the Reach is owned (tests, hot module replacement). Source: src/context/ReachProvider.tsx.

### HIGH: Creating the Reach in a component

`useMemo(() => new Reach(…), [])` or `useState(() => new Reach(…))` creates a session per mount that nothing disposes, and each copy keeps its own endpoint results. Create it at module scope and pass it to the provider. Source: docs/getting-started.md#create-the-reach.

### HIGH: Expecting the hooks to check

`useEndpoint(api)` shows `freshness: "never"` until something calls `check()` or holds `monitor()`. Mounting a hundred readers sends nothing. Source: docs/react.md.

### MEDIUM: Looking up endpoints through context

`useReach()` returns only `{ state, start }`, so `useReach().endpoint("api")` fails to compile. Import the typed handle, `network.endpoint("api")`, from the module that owns the Reach. Source: src/types/ReachNetwork.ts.

### MEDIUM: A selector that builds a new object

`useNetwork(network, (state) => ({ type: state.connection.type, saveData: state.preferences.saveData }))` re-renders on every change of the network state, because each selection is a new object. Select a primitive per hook, or pass `{ isEqual }` that compares the fields. Source: src/utils/createSelection.ts.

### MEDIUM: Creating a condition in render

`useCondition(network.condition({ metered: false }))` creates a new condition on every render, so the hook subscribes again each time. Create conditions at module scope, or memoize them on what they depend on. Source: packages/core/src/utils/Reach.ts.

## Completion

- One `ReachProvider` (with `start`, unless the entry file starts the Reach) wraps the tree; nothing in React creates or disposes the Reach.
- Components read through `useNetwork`, `useCondition` and `useEndpoint`; none copies Reach values into state.
- Checks run from event handlers and monitors from effects that return the release.
- Conditions and endpoint handles come from module scope.
- Component tests render over a mock network inside `act`.
