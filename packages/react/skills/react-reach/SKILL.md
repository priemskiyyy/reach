---
name: react-reach
description: "Use when showing network state in React or React Native
  components with @priemskiyyy/reach-react: providing the Reach to the tree,
  reading the network, a condition or an endpoint in render, checking or
  monitoring your API from a component, acting on a network change from a
  component, server rendering and hydration, and testing components. Not for
  creating or disposing the Reach (reach-runtime) or writing conditions
  (network-conditions)."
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

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first: this skill covers only the component side. The Reach and its conditions are created at module scope. The hooks observe them, and never start the runtime, check an endpoint or monitor one. The package needs React 19.2 or later.

## Rules

- Render one `ReachProvider`, with `start` unless the entry file starts the Reach (see Setup).
- Read Reach in render through `useNetwork`, `useCondition` and `useEndpoint`, never by copying it into state (see Choose the hook).
- Map every condition status in the hook's selector (see Decide in render from a condition).
- Check from event handlers, and monitor from an effect that returns the release (see Check on a user action, monitor in an effect).
- Act on a change by subscribing: at the entry for app-wide work, in one effect for a component's own work, and never in an effect on a hook's value (see React to a change by subscribing).
- Create the Reach, its conditions and its endpoint handles at module scope (see Setup).

## Setup

```tsx
// src/App.tsx
import { ReachProvider, useCondition } from "@priemskiyyy/reach-react";
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

const OfflineBanner = () => {
  const isOffline = useCondition(
    disconnected,
    ({ status }) => status === "met",
  );

  return isOffline ? <p role="status">You are offline.</p> : null;
};

export const App = () => (
  <ReachProvider network={network} start>
    <OfflineBanner />
  </ReachProvider>
);
```

- `ReachProvider` publishes a Reach to the tree. With `start`, it holds one runtime lease while mounted and releases only that lease on unmount. It never disposes the Reach and starts no monitor.
- Leave `start` off when the entry file already starts the Reach.

## Core Patterns

### Choose the hook

Use this when a component reads the network, a condition or an endpoint.

| Hook                                           | Reads                                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| `useNetwork()`                                 | the provider's network state                                                       |
| `useNetwork(network, selector?, options?)`     | a Reach's network state, or a selection of it                                      |
| `useCondition(condition, selector?, options?)` | a condition's `{ status, reasons }`, or a selection of it                          |
| `useEndpoint(endpoint, selector?, options?)`   | an endpoint handle's state, or a selection of it                                   |
| `useReach()`                                   | the provider's Reach as `{ state, start }`, for `useNetwork(useReach(), selector)` |

- Hooks read through `useSyncExternalStore`. They subscribe while mounted, never tear, and re-render only when what they return changes.
- With a selector, `options.isEqual` decides whether a new selection is a change. It is `Object.is` by default.
- Outside a provider, `useNetwork()` without arguments and `useReach()` throw. The error is a `ReachError` with `INVALID_CONFIGURATION`. The other hooks take what they read as an argument.

### Decide in render from a condition

Use this when a component renders a decision, such as a video quality.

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

- Create conditions once at module scope, or in a module of conditions, and pass them in.
- The selector maps all three statuses, and the component re-renders only when the decision changes.

### Check on a user action, monitor in an effect

Use this when a component shows your API's status or lets the user check it.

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

- `monitor()` returns its own release, so returning it from the effect releases it on unmount. Several mounted monitors share the endpoint's one policy.
- A failed endpoint resolves `check()` with the verdict `fail` and shows in `status`.
- A rejection means the check could not answer, and it never reaches the endpoint's state. Catch it, and keep it in state only to show why.

### React to a change by subscribing

Use this when a change must trigger work, such as telling the user the connection dropped, rather than only render a value.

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

- The hook renders the value. The subscription acts once on each later change, and the effect returns the unsubscribe function.
- `subscribe` never calls the listener at once. A reaction that also needs the value at mount calls `handleChange()` once in the effect.
- `useEffectEvent` lets the listener read the latest props without subscribing again.
- Work that belongs to the whole app, such as flushing an outbox, logging or analytics, subscribes once at the entry instead (see Reacting to a hook's value with `useEffect`). Two reactions are already covered: the monitor's `network-change` trigger checks an endpoint again (endpoint-checks), and TanStack Query refetches on reconnect through `@priemskiyyy/reach-tanstack-query#tanstack-query-online`.

## References

- Read [server rendering](references/server-rendering.md) before rendering components on a server or hydrating them.
- Read [testing components](references/testing.md) before writing a component test over the mock network.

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

The effect acts a render and a commit late and fires on mount. It misses a drop and a recovery that both happen between two renders, runs once per mounted copy, and stops when the component unmounts. The subscription at the entry runs once per change for the life of the app, and the first call covers a condition already met when it subscribes. Source: packages/core/src/types/ObservableValue.ts.

### HIGH: Checking or monitoring during render

Wrong:

```tsx
import { network } from "src/network";

const api = network.endpoint("api");

export const CheckNow = () => {
  api.check().catch((error: unknown) => {
    console.warn("The check could not run", error);
  });

  return <p>Checking</p>;
};
```

Correct:

```tsx
import { network } from "src/network";

const api = network.endpoint("api");

export const CheckNow = () => (
  <button
    type="button"
    onClick={() => {
      api.check().catch((error: unknown) => {
        console.warn("The check could not run", error);
      });
    }}
  >
    Check now
  </button>
);
```

`api.check()` or `api.monitor()` in a component body runs on every render, twice in Strict Mode, and on the server, and a monitor taken in render is never released. Check in an event handler, and monitor in an effect that returns the release. Source: docs/react.md#side-effects-stay-yours.

### HIGH: Disposing the Reach in an effect cleanup

Wrong:

```tsx
import { ReachProvider } from "@priemskiyyy/reach-react";
import { useEffect } from "react";
import { network } from "src/network";

export const App = () => {
  useEffect(() => () => network.dispose(), []);

  return <ReachProvider network={network}>{null}</ReachProvider>;
};
```

Correct:

```tsx
import { ReachProvider } from "@priemskiyyy/reach-react";
import { network } from "src/network";

export const App = () => (
  <ReachProvider network={network} start>
    {null}
  </ReachProvider>
);
```

Disposing in a cleanup breaks the Reach for good: Strict Mode runs the cleanup right after mount, and `start()` after disposal throws `DISPOSED`. Let the provider hold the lease, and dispose only where the Reach is owned, such as tests and hot module replacement. Source: src/context/ReachProvider.tsx.

### HIGH: Creating the Reach in a component

Wrong:

```tsx
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { ReachProvider } from "@priemskiyyy/reach-react";
import { useState } from "react";

export const App = () => {
  const [network] = useState(() => new Reach({ adapter: browser() }));

  return (
    <ReachProvider network={network} start>
      {null}
    </ReachProvider>
  );
};
```

Correct:

```tsx
import { ReachProvider } from "@priemskiyyy/reach-react";
import { network } from "src/network";

export const App = () => (
  <ReachProvider network={network} start>
    {null}
  </ReachProvider>
);
```

`useMemo(() => new Reach(…), [])` or `useState(() => new Reach(…))` creates a session per mount that nothing disposes, and each copy keeps its own endpoint results. Create the Reach at module scope and pass it to the provider. Source: docs/getting-started.md#create-the-reach.

### HIGH: Expecting the hooks to check

Wrong:

```tsx
import { useEndpoint } from "@priemskiyyy/reach-react";
import { network } from "src/network";

const api = network.endpoint("api");

export const ApiBadge = () => <span>{useEndpoint(api).status}</span>;
```

Correct:

```tsx
import { useEndpoint } from "@priemskiyyy/reach-react";
import { useEffect } from "react";
import { network } from "src/network";

const api = network.endpoint("api");

export const ApiBadge = () => {
  const { status } = useEndpoint(api);

  useEffect(() => api.monitor(), []);

  return <span>{status}</span>;
};
```

`useEndpoint(api)` shows `freshness: "never"` until something calls `check()` or holds `monitor()`, so mounting a hundred readers sends nothing. Source: docs/react.md.

### MEDIUM: Looking up endpoints through context

`useReach()` returns only `{ state, start }`, so `useReach().endpoint("api")` fails to compile. Import the typed handle, `network.endpoint("api")`, from the module that owns the Reach. Source: src/types/ReachNetwork.ts.

### MEDIUM: A selector that builds a new object

`useNetwork(network, (state) => ({ type: state.connection.type, saveData: state.preferences.saveData }))` re-renders on every change of the network state, because each selection is a new object. Select a primitive per hook, or pass `{ isEqual }` that compares the fields. Source: src/utils/createSelection.ts.

### MEDIUM: Creating a condition in render

`useCondition(network.condition({ metered: false }))` creates a new condition on every render, so the hook subscribes again each time. Create conditions at module scope, or memoize them on what they depend on. Source: packages/core/src/utils/Reach.ts.

## Completion

- Search for `ReachProvider`, `new Reach(` and `dispose(`. One provider wraps the tree, with `start` unless the entry file starts the Reach, and nothing in React creates or disposes the Reach. If not, move the Reach to its module and let the provider hold the lease.
- Search components for `useState` and `useEffect` next to Reach values. None copies a Reach value into state or reacts to a hook's value. If one does, read it with a hook, or move the reaction into a subscription.
- Search for `.check(` and `.monitor(`. Checks run from event handlers, and monitors from effects that return the release. If one runs in render, move it.
- Search for `network.condition(` and `network.endpoint(` inside components. None is called in render. If one is, move it to module scope.
- Run the component tests. They render over a mock network and emit inside `act`. If a test mocks a hook, rewrite it over the mock network.
