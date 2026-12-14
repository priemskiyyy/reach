---
name: vue-reach
description: "Use when showing network state in Vue 3 components with
  @priemskiyyy/reach-vue: providing the Reach to the app, reading the
  network, a condition or an endpoint as refs, writing your own composables
  on top, checking or monitoring your API from a component, acting on a
  network change from a component, and server rendering and hydration. Not
  for creating or disposing the Reach (reach-runtime) or writing conditions
  (network-conditions)."
metadata:
  purpose: "Teach Vue components to observe Reach through composables called in setup, which subscribe once mounted and return read-only computed refs, instead of copying values out of refs or calling composables where nothing ever subscribes."
  type: framework
  framework: vue
  library: "@priemskiyyy/reach-vue"
  library_version: "0.1.0"
sources:
  - src/index.ts
  - src/context/ReachProvider.ts
  - src/composables/useNetwork.ts
  - src/composables/useReach.ts
  - src/composables/internal/useSelectedValue.ts
  - priemskiyyy/reach:docs/vue.md
  - priemskiyyy/reach:docs/server-rendering.md
requires:
  - "@priemskiyyy/reach#reach-runtime"
  - "@priemskiyyy/reach#network-conditions"
---

# Reach in Vue

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first: this skill covers only the component side. `@priemskiyyy/reach-vue` needs Vue 3.5.42 or later. Its composables observe only: they never start the runtime, check an endpoint or monitor one.

## Rules

- Render one `ReachProvider`, with `start` unless the entry file starts the Reach (see Setup).
- Call composables in `setup`, and read their refs in templates or `computed`, never by copying `.value` (see Choose the composable).
- Map every condition status in the composable's selector (see Compose your own composable).
- Check from handlers, and monitor in `onMounted` with the release in `onUnmounted` (see Check on a user action, monitor while mounted).
- Act on a change by subscribing: at the entry for app-wide work, in `onMounted` for a component's own work, and never in a watcher on a composable's ref (see React to a change by subscribing).

## Setup

```vue
<!-- src/App.vue -->
<script setup lang="ts">
import { ReachProvider } from "@priemskiyyy/reach-vue";
import NetworkStatus from "src/NetworkStatus.vue";
import { network } from "src/network";
</script>

<template>
  <ReachProvider :network="network" start>
    <NetworkStatus />
  </ReachProvider>
</template>
```

```vue
<!-- src/NetworkStatus.vue -->
<script setup lang="ts">
import { useCondition, useNetwork } from "@priemskiyyy/reach-vue";
import { network } from "src/network";

const type = useNetwork(network, (state) => state.connection.type);
// Unknown is not offline, so only a known disconnection shows the banner.
const offline = useCondition(
  network.condition({ connection: "disconnected" }),
  ({ status }) => status === "met",
);
</script>

<template>
  <p v-if="offline" role="status">You are offline.</p>
  <small>{{ type }}</small>
</template>
```

- `ReachProvider` publishes a Reach to the components below and follows a new `network` prop.
- With `start`, it holds one runtime lease while mounted and releases only that lease on unmount. It never disposes the Reach and starts no monitor.

## Core Patterns

### Choose the composable

Use this when a component reads the network, a condition or an endpoint.

| Composable                                     | Returns a read-only computed ref of                          |
| ---------------------------------------------- | ------------------------------------------------------------ |
| `useNetwork()`                                 | the provider's network state, following a new `network` prop |
| `useNetwork(network, selector?, options?)`     | that Reach's network state, or a selection of it             |
| `useCondition(condition, selector?, options?)` | a condition's `{ status, reasons }`, or a selection of it    |
| `useEndpoint(endpoint, selector?, options?)`   | an endpoint handle's state, or a selection of it             |
| `useReach()`                                   | the provider's Reach as `{ state, start }`                   |

- Call composables in `setup` or `<script setup>`. Each one subscribes in `onMounted` and unsubscribes when the component unmounts.
- With a selector, the ref notifies only when the selection changes. `options.isEqual` decides, and it is `Object.is` by default.
- Outside a provider, `useNetwork()` without arguments and `useReach()` throw. The error is a `ReachError` with `INVALID_CONFIGURATION`.
- Setup runs once per component, so creating a condition there is fine.

### Compose your own composable

Use this when several components share a decision, such as a video quality.

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { useCondition } from "@priemskiyyy/reach-vue";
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

- Return refs or computed refs, never `.value`, so the caller stays reactive.
- Map in the selector rather than in a `computed` over a second ref, so the ref notifies only when the decision changes.
- A composable built on Reach's composables must itself be called from `setup`.

### Check on a user action, monitor while mounted

Use this when a component shows your API's status or lets the user check it.

```vue
<!-- src/ApiStatus.vue -->
<script setup lang="ts">
import { useEndpoint } from "@priemskiyyy/reach-vue";
import { onMounted, onUnmounted, shallowRef } from "vue";
import { network } from "src/network";

const api = network.endpoint("api");
const state = useEndpoint(api);
const problem = shallowRef<string | null>(null);

onMounted(() => {
  onUnmounted(api.monitor());
});

const checkNow = () => {
  problem.value = null;
  api.check().catch((error: unknown) => {
    problem.value =
      error instanceof Error ? error.message : "The check could not run.";
  });
};
</script>

<template>
  <section>
    <p v-if="state.checking">Checking the API</p>
    <p v-else>API: {{ state.status }}</p>
    <p v-if="problem !== null">{{ problem }}</p>
    <button type="button" @click="checkNow">Check now</button>
  </section>
</template>
```

- Monitor in `onMounted`, so it never runs on the server.
- Register the release with `onUnmounted` inside it. A hook registered while `onMounted` runs belongs to the same component and runs on its unmount.
- A failed endpoint resolves `check()` with the verdict `fail` and shows in `state`.
- A rejection means the check could not answer, and it never reaches the endpoint's state. Catch it, and keep it only to show why.

### React to a change by subscribing

Use this when a change must trigger work, such as telling the parent the connection dropped, rather than only render a value.

```vue
<!-- src/ConnectionNotice.vue -->
<script setup lang="ts">
import { useCondition } from "@priemskiyyy/reach-vue";
import { onMounted, onUnmounted } from "vue";
import { network } from "src/network";

const emit = defineEmits<{ disconnect: [] }>();

// Unknown is not offline, so only a known disconnection shows the notice or emits disconnect.
const disconnected = network.condition({ connection: "disconnected" });
const isOffline = useCondition(disconnected, ({ status }) => status === "met");

onMounted(() => {
  onUnmounted(
    disconnected.subscribe(() => {
      if (disconnected.get().status === "met") {
        emit("disconnect");
      }
    }),
  );
});
</script>

<template>
  <p v-if="isOffline" role="status">You are offline.</p>
</template>
```

- The composable renders the value. The subscription acts once on each later change, and `onUnmounted` removes it.
- `subscribe` never calls the listener at once. A reaction that also needs the value at mount runs once in `onMounted`.
- The listener needs no wrapper to see the latest props: Vue's `props` object is reactive and always current.
- Work that belongs to the whole app, such as flushing an outbox, logging or analytics, subscribes once at the entry instead (see Watching a composable's ref to react to a change). Refetching on reconnect is TanStack Query's job once its online manager hears Reach (`@priemskiyyy/reach-tanstack-query#tanstack-query-online`).

## Server rendering and hydration

Mounted hooks never run on the server, so the provider holds no lease there and the composables never subscribe. Until mounted, they read the same snapshots as the React binding:

- every fact is unknown;
- every condition is `unknown` with the reason `unobserved`;
- every endpoint is never checked and unscoped.

Server and hydrating client render the same markup.

## Common Mistakes

### HIGH: Copying `.value` out of the ref

Wrong:

```ts
import { useNetwork } from "@priemskiyyy/reach-vue";
import { network } from "src/network";

export const useConnectionLabel = () => {
  const { value: state } = useNetwork(network);

  return `${state.connection.status} over ${state.connection.type}`;
};
```

Correct:

```ts
import { useNetwork } from "@priemskiyyy/reach-vue";
import { computed } from "vue";
import { network } from "src/network";

export const useConnectionLabel = () => {
  const state = useNetwork(network);

  return computed(
    () =>
      `${state.value.connection.status} over ${state.value.connection.type}`,
  );
};
```

In setup the ref still holds the unknown snapshot, because it subscribes only once mounted, so the copied string says `unknown` forever. Source: src/composables/internal/useSelectedValue.ts.

### HIGH: Watching a composable's ref to react to a change

Wrong:

```vue
<script setup lang="ts">
import { useCondition } from "@priemskiyyy/reach-vue";
import { watch } from "vue";
import { network } from "src/network";
import { outbox } from "src/outbox";

const isConnected = useCondition(
  network.condition({ connection: "connected" }),
  ({ status }) => status === "met",
);

watch(isConnected, (connected) => {
  if (connected) {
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

The ref holds the unknown snapshot until mounted, so the watcher fires on mount when it first reads the real value. It also runs once per mounted copy and stops when the component unmounts. The subscription at the entry runs once per change for the life of the app; the first call covers a condition already met when it subscribes. Source: src/composables/internal/useSelectedValue.ts.

### HIGH: Calling composables outside setup

Wrong:

```ts
// src/stores/connection.ts
import { useCondition } from "@priemskiyyy/reach-vue";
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

A composable called in a store, a plain module, a timer or an event handler has no component. `onMounted` never runs, so the ref never subscribes and stays the unknown snapshot, and `useNetwork()` without a Reach throws `INVALID_CONFIGURATION`. Outside components, read `network.state.get()` or a condition's `get()`, and `subscribe` (see reach-runtime). Source: src/composables/internal/useSelectedValue.ts.

### HIGH: Checking or monitoring in setup

Wrong:

```vue
<script setup lang="ts">
import { useEndpoint } from "@priemskiyyy/reach-vue";
import { network } from "src/network";

const api = network.endpoint("api");
const state = useEndpoint(api);

api.monitor();
</script>

<template>
  <p>API: {{ state.status }}</p>
</template>
```

Correct:

```vue
<script setup lang="ts">
import { useEndpoint } from "@priemskiyyy/reach-vue";
import { onMounted, onUnmounted } from "vue";
import { network } from "src/network";

const api = network.endpoint("api");
const state = useEndpoint(api);

onMounted(() => {
  onUnmounted(api.monitor());
});
</script>

<template>
  <p>API: {{ state.status }}</p>
</template>
```

`api.monitor()` called directly in setup also runs on the server and is never released, and `api.check()` there runs during server rendering. Monitor in `onMounted` with a release in `onUnmounted`, and check from handlers. Source: docs/vue.md.

### HIGH: Disposing the Reach on unmount

Wrong:

```vue
<script setup lang="ts">
import { ReachProvider } from "@priemskiyyy/reach-vue";
import { onUnmounted } from "vue";
import { network } from "src/network";

onUnmounted(() => {
  network.dispose();
});
</script>

<template>
  <ReachProvider :network="network" start>
    <slot />
  </ReachProvider>
</template>
```

Correct:

```vue
<script setup lang="ts">
import { ReachProvider } from "@priemskiyyy/reach-vue";
import { network } from "src/network";
</script>

<template>
  <ReachProvider :network="network" start>
    <slot />
  </ReachProvider>
</template>
```

Disposing on unmount breaks the Reach for the whole app, and `start()` after disposal throws `DISPOSED`. The provider releases its own lease; dispose only where the Reach is owned. Source: src/context/ReachProvider.ts.

### MEDIUM: Writing to the ref

The refs are read-only computed refs: assigning `.value` fails to compile and Vue warns at runtime. Change the network through the source, or derive your own state with `computed`. Source: src/composables/useNetwork.ts.

### MEDIUM: Looking up endpoints through `useReach`

`useReach()` returns a computed ref of `{ state, start }` only, so `useReach().value.endpoint("api")` fails to compile. Import the typed handle, `network.endpoint("api")`. Source: src/types/ReachNetwork.ts.

## Completion

- Search for `ReachProvider`, `new Reach(` and `dispose(`. One provider wraps the app, with `start` unless the entry file starts the Reach, and no component creates or disposes the Reach. If not, move the Reach to its module and let the provider hold the lease.
- Search for Reach composables outside `.vue` files and composables. Each is called from `setup`, and its refs are read in templates or `computed`. If one runs in a store or copies `.value`, read `get()` there or return the ref.
- Search for `watch(` on a Reach ref, and for `.monitor(` and `.check(`. No watcher reacts to a Reach ref, monitors start in `onMounted` with a release in `onUnmounted`, and checks run from handlers. If not, move them as shown above.
- Run `vue-tsc --noEmit`. It passes on every component that uses the composables. If it fails, fix the types before relying on the component.
