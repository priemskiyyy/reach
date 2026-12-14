---
name: svelte-reach
description: "Use when showing network state in Svelte 5 components with
  @priemskiyyy/reach-svelte: providing the Reach to the app, reading the
  network, a condition or an endpoint through current, writing your own
  utilities on top, checking or monitoring your API from a component,
  acting on a network change from a component, server rendering and
  hydration, and fixing effect_orphan or lifecycle_outside_component errors.
  Not for creating or disposing the Reach (reach-runtime) or writing
  conditions (network-conditions)."
metadata:
  purpose: "Teach Svelte components to observe Reach through utilities called during component initialization and read through current, instead of destructuring current, copying it into $state or calling utilities where Svelte cannot own their effect."
  type: framework
  framework: svelte
  library: "@priemskiyyy/reach-svelte"
  library_version: "0.1.0"
sources:
  - src/index.ts
  - src/context/ReachProvider.svelte
  - src/utilities/useNetwork.ts
  - src/utilities/internal/useSelectedValue.svelte.ts
  - priemskiyyy/reach:docs/svelte.md
  - priemskiyyy/reach:docs/server-rendering.md
requires:
  - "@priemskiyyy/reach#reach-runtime"
  - "@priemskiyyy/reach#network-conditions"
---

# Reach in Svelte

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first: this skill covers only the component side. `@priemskiyyy/reach-svelte` needs Svelte 5.57 or later. It ships its sources, which the application's Svelte compiler compiles through the Svelte Vite plugin or SvelteKit. Its utilities observe only: they never start the runtime, check an endpoint or monitor one.

## Rules

- Render one `ReachProvider`, with `start` unless the entry file starts the Reach (see Setup).
- Call utilities in the component's `<script>`, and read `.current` where the value is used, never destructured or copied into `$state` (see Choose the utility).
- Map every condition status in the utility's selector (see Compose your own utility).
- Check from handlers, and monitor in an `$effect` that returns the release (see Check on a user action, monitor while mounted).
- Act on a change by subscribing: at the entry for app-wide work, in one `$effect` for a component's own work, and never in an `$effect` that reads `current` (see React to a change by subscribing).

## Setup

```svelte
<!-- src/App.svelte -->
<script lang="ts">
  import { ReachProvider } from "@priemskiyyy/reach-svelte";
  import NetworkStatus from "src/NetworkStatus.svelte";
  import { network } from "src/network";
</script>

<ReachProvider {network} start>
  <NetworkStatus />
</ReachProvider>
```

```svelte
<!-- src/NetworkStatus.svelte -->
<script lang="ts">
  import { useCondition, useNetwork } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";

  const type = useNetwork(network, (state) => state.connection.type);
  // Unknown is not offline, so only a known disconnection shows the banner.
  const offline = useCondition(
    network.condition({ connection: "disconnected" }),
    ({ status }) => status === "met",
  );
</script>

{#if offline.current}
  <p role="status">You are offline.</p>
{/if}
<small>{type.current}</small>
```

- `ReachProvider` publishes a Reach to the components below and follows a new `network` prop.
- With `start`, it holds one runtime lease while mounted and releases only that lease on unmount. It never disposes the Reach and starts no monitor.

## Core Patterns

### Choose the utility

Use this when a component reads the network, a condition or an endpoint.

| Utility                                        | Returns, read through `current`                              |
| ---------------------------------------------- | ------------------------------------------------------------ |
| `useNetwork()`                                 | the provider's network state, following a new `network` prop |
| `useNetwork(network, selector?, options?)`     | that Reach's network state, or a selection of it             |
| `useCondition(condition, selector?, options?)` | a condition's `{ status, reasons }`, or a selection of it    |
| `useEndpoint(endpoint, selector?, options?)`   | an endpoint handle's state, or a selection of it             |
| `useReach()`                                   | the provider's Reach as `{ state, start }`                   |

- Call utilities during component initialization, in the component's `<script>`. Each one subscribes in an `$effect`, so it subscribes after mount and unsubscribes when the component is destroyed.
- Read `.current` where the value is used, in the template, a `$derived` or an effect, and Svelte tracks it.
- With a selector, `current` changes only when the selection changes. `options.isEqual` decides, and it is `Object.is` by default.
- Outside a provider, `useNetwork()` without arguments and `useReach()` throw. The error is a `ReachError` with `INVALID_CONFIGURATION`.

### Compose your own utility

Use this when several components share a decision, such as a video quality.

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { useCondition } from "@priemskiyyy/reach-svelte";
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

- Map in the selector, so `current` changes only when the decision changes.
- Return the utility's result. When you combine several, return an object with a `current` getter, the way Svelte's own reactive classes do, so the caller reads it where it is used.
- A utility built on Reach's utilities is called during component initialization too.

### Check on a user action, monitor while mounted

Use this when a component shows your API's status or lets the user check it.

```svelte
<!-- src/ApiStatus.svelte -->
<script lang="ts">
  import { useEndpoint } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";

  const api = network.endpoint("api");
  const apiState = useEndpoint(api);
  let problem = $state<string | null>(null);

  $effect(() => api.monitor());

  const checkNow = () => {
    problem = null;
    api.check().catch((error: unknown) => {
      problem =
        error instanceof Error ? error.message : "The check could not run.";
    });
  };
</script>

<p>
  {apiState.current.checking
    ? "Checking the API"
    : `API: ${apiState.current.status}`}
</p>
{#if problem !== null}
  <p>{problem}</p>
{/if}
<button type="button" onclick={checkNow}>Check now</button>
```

- `monitor()` returns its release, and `$effect` runs a returned function on teardown, so the monitor ends with the component.
- Effects never run on the server.
- A failed endpoint resolves `check()` with the verdict `fail`. A rejection means the check could not answer, and it never reaches the endpoint's state; catch it, and keep it only to show why.

### React to a change by subscribing

Use this when a change must trigger work, such as telling the parent the connection dropped, rather than only render a value.

```svelte
<!-- src/ConnectionNotice.svelte -->
<script lang="ts">
  import { useCondition } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";

  type ConnectionNoticeProps = { ondisconnect: () => void };

  const props: ConnectionNoticeProps = $props();

  // Unknown is not offline, so only a known disconnection shows the notice or calls ondisconnect.
  const disconnected = network.condition({ connection: "disconnected" });
  const isOffline = useCondition(
    disconnected,
    ({ status }) => status === "met",
  );

  $effect(() =>
    disconnected.subscribe(() => {
      if (disconnected.get().status === "met") {
        props.ondisconnect();
      }
    }),
  );
</script>

{#if isOffline.current}
  <p role="status">You are offline.</p>
{/if}
```

- The utility renders the value. The subscription acts once on each later change, and `$effect` removes it on teardown.
- The effect reads nothing reactive itself, so it runs once. `subscribe` never calls the listener at once, so a reaction that also needs the value at mount runs once in the effect.
- Reading `props.ondisconnect` inside the listener always finds the latest prop.
- Work that belongs to the whole app, such as flushing an outbox, logging or analytics, subscribes once at the entry instead (see Reacting to `current` with `$effect`). Refetching on reconnect is TanStack Query's job once its online manager hears Reach (`@priemskiyyy/reach-tanstack-query#tanstack-query-online`).

## Server rendering and hydration

Effects never run on the server and run after mount on the client, so the provider holds no lease on the server. Until mounted, the utilities read the same snapshots as the React binding:

- every fact is unknown;
- every condition is `unknown` with the reason `unobserved`;
- every endpoint is never checked and unscoped.

Server and hydrating client render the same markup.

## Common Mistakes

### HIGH: Destructuring `current`

Wrong:

```svelte
<script lang="ts">
  import { useNetwork } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";

  const { current: state } = useNetwork(network);
</script>

<p>{state.connection.status}</p>
```

Correct:

```svelte
<script lang="ts">
  import { useNetwork } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";

  const state = useNetwork(network);
</script>

<p>{state.current.connection.status}</p>
```

Destructuring reads `current` once, during initialization, before the utility's effect has subscribed: the copy is the unknown snapshot and never changes. The same goes for `let status = $state(condition.current)`. Source: src/utilities/internal/useSelectedValue.svelte.ts.

### HIGH: Reacting to `current` with `$effect`

Wrong:

```svelte
<script lang="ts">
  import { useCondition } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";
  import { outbox } from "src/outbox";

  const isConnected = useCondition(
    network.condition({ connection: "connected" }),
    ({ status }) => status === "met",
  );

  $effect(() => {
    if (isConnected.current) {
      outbox.flush();
    }
  });
</script>
```

Correct:

```ts
// src/main.ts
import { network } from "src/network";
import { outbox } from "src/outbox";

const connected = network.condition({ connection: "connected" });

// Unknown waits: the listener runs again once the link is known.
const flushIfConnected = () => {
  if (connected.get().status !== "met") {
    return;
  }

  outbox.flush();
};

flushIfConnected();
connected.subscribe(flushIfConnected);
```

`current` holds the unknown snapshot until the utility's own effect runs, so this effect runs again on mount when the real value arrives. It also runs once per mounted copy and stops when the component is destroyed. The subscription at the entry runs once per change for the life of the app; the first call covers a condition already met when it subscribes. Source: src/utilities/internal/useSelectedValue.svelte.ts.

### HIGH: Calling utilities outside component initialization

Wrong:

```ts
// src/stores/connection.ts
import { useCondition } from "@priemskiyyy/reach-svelte";
import { network } from "src/network";

export const isOffline = useCondition(
  network.condition({ connection: "disconnected" }),
  ({ status }) => status === "met",
);
```

Correct:

```ts
// src/stores/connection.ts
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

export const readDisconnected = () => disconnected.get().status;
export const followDisconnected = (listener: () => void) =>
  disconnected.subscribe(listener);
```

A utility called from a module, a store, a timer or an event handler throws. `useCondition` and `useEndpoint` throw Svelte's `effect_orphan`. `useNetwork` and `useReach` throw `lifecycle_outside_component`. Call them in the component's `<script>`; outside components, read `network.state.get()` or a condition's `get()`, and `subscribe` (see reach-runtime). Source: src/utilities/internal/useSelectedValue.svelte.ts.

### HIGH: Monitoring or checking at the top of the script

Wrong:

```svelte
<script lang="ts">
  import { useEndpoint } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";

  const api = network.endpoint("api");
  const apiState = useEndpoint(api);

  api.monitor();
</script>

<p>API: {apiState.current.status}</p>
```

Correct:

```svelte
<script lang="ts">
  import { useEndpoint } from "@priemskiyyy/reach-svelte";
  import { network } from "src/network";

  const api = network.endpoint("api");
  const apiState = useEndpoint(api);

  $effect(() => api.monitor());
</script>

<p>API: {apiState.current.status}</p>
```

`api.monitor()` called directly in `<script>` also runs during server rendering and is never released, and `api.check()` there runs on the server too. Monitor in `$effect(() => api.monitor())` and check from handlers. Source: docs/svelte.md.

### HIGH: Disposing the Reach in `onDestroy`

Wrong:

```svelte
<script lang="ts">
  import { ReachProvider } from "@priemskiyyy/reach-svelte";
  import type { Snippet } from "svelte";
  import { onDestroy } from "svelte";
  import { network } from "src/network";

  type AppProps = { children: Snippet };

  const { children }: AppProps = $props();

  onDestroy(() => network.dispose());
</script>

<ReachProvider {network} start>
  {@render children()}
</ReachProvider>
```

Correct:

```svelte
<script lang="ts">
  import { ReachProvider } from "@priemskiyyy/reach-svelte";
  import type { Snippet } from "svelte";
  import { network } from "src/network";

  type AppProps = { children: Snippet };

  const { children }: AppProps = $props();
</script>

<ReachProvider {network} start>
  {@render children()}
</ReachProvider>
```

Disposing in `onDestroy` breaks the Reach for the whole app, and `start()` after disposal throws `DISPOSED`. The provider releases its own lease; dispose only where the Reach is owned. Source: src/context/ReachProvider.svelte.

### MEDIUM: Looking up endpoints through `useReach`

`useReach().current` is `{ state, start }` only, so `.endpoint("api")` fails to compile. Import the typed handle, `network.endpoint("api")`. Source: src/types/ReachNetwork.ts.

## Completion

- Search for `ReachProvider`, `new Reach(` and `dispose(`. One provider wraps the app, with `start` unless the entry file starts the Reach, and no component creates or disposes the Reach. If not, move the Reach to its module and let the provider hold the lease.
- Search for Reach utilities outside `.svelte` files and utilities, and for destructured `current`. Each utility runs in a component's `<script>`, and `.current` is read where it is used. If not, move the call, or read `get()` outside components.
- Search for `$effect` blocks that read a Reach `current`. Also search for `.monitor(` and `.check(`. No effect reacts to `current`, monitors run in `$effect`, and checks run from handlers. If not, move them as shown above.
- Run `svelte-check --fail-on-warnings`. It passes on every component that uses the utilities. If it fails, fix the component before relying on it.
