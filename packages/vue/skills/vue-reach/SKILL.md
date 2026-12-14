---
name: vue-reach
description: "Use when reading Reach network state in Vue 3 with
  @priemskiyyy/reach-vue: ReachProvider with :network and start,
  useNetwork, useCondition, useEndpoint and useReach as read-only computed
  refs, selectors and isEqual, composables that must run in setup, checking
  or monitoring endpoints from handlers and lifecycle hooks, server rendering
  and hydration, and testing components over a mock Reach. Not for creating
  or disposing the Reach (reach-runtime) or writing conditions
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

`ReachProvider` publishes a Reach to the components below and follows a new `network` prop. With `start`, it holds one runtime lease while mounted and releases only that lease on unmount; it never disposes the Reach and starts no monitor.

## Core Patterns

### Choose the composable

| Composable                                     | Returns a read-only computed ref of                          |
| ---------------------------------------------- | ------------------------------------------------------------ |
| `useNetwork()`                                 | the provider's network state, following a new `network` prop |
| `useNetwork(network, selector?, options?)`     | that Reach's network state, or a selection of it             |
| `useCondition(condition, selector?, options?)` | a condition's `{ status, reasons }`, or a selection of it    |
| `useEndpoint(endpoint, selector?, options?)`   | an endpoint handle's state, or a selection of it             |
| `useReach()`                                   | the provider's Reach as `{ state, start }`                   |

Call composables in `setup` (or `<script setup>`). Each one subscribes in `onMounted` and unsubscribes when the component unmounts. With a selector, the ref notifies only when the selection changes; `options.isEqual`, `Object.is` by default, decides. `useNetwork()` without arguments and `useReach()` throw a `ReachError` with `INVALID_CONFIGURATION` outside a provider. Setup runs once per component, so creating a condition there is fine.

### Compose your own composable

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

Return refs or computed refs, never `.value`, so the caller stays reactive. Map in the selector rather than in a `computed` over a second ref, so the ref notifies only when the decision changes. A composable built on Reach's composables must itself be called from `setup`.

### Check on a user action, monitor while mounted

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

Monitor in `onMounted` so it never runs on the server, and register the release with `onUnmounted` inside it: a hook registered while `onMounted` runs belongs to the same component and runs on its unmount. A failed endpoint resolves `check()` with verdict `fail` and shows in `state`; a rejection means the check could not answer; catch it to show why.

### React to a change by subscribing

Use this when a change must trigger work, such as telling the parent the connection dropped, rather than only render a value.

```vue
<!-- src/ConnectionNotice.vue -->
<script setup lang="ts">
import { useCondition } from "@priemskiyyy/reach-vue";
import { onMounted, onUnmounted } from "vue";
import { network } from "src/network";

const emit = defineEmits<{ disconnect: [] }>();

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

The composable renders the value; the subscription acts on each later change, once per change, and `onUnmounted` removes it. `subscribe` never calls the listener at once, so a reaction that also needs the value at mount runs once in `onMounted`. The listener needs no wrapper to see the latest props: Vue's `props` object is reactive and always current. Work that belongs to the whole app, such as flushing an outbox, logging or analytics, subscribes once at the entry instead (see the mistake below); refetching on reconnect is TanStack Query's job once its online manager hears Reach (`@priemskiyyy/reach-tanstack-query#tanstack-query-online`).

### Server rendering and hydration

Mounted hooks never run on the server, so the provider holds no lease there and the composables never subscribe. Until mounted they read the same snapshots as the React binding: every fact unknown, every condition `unknown` with the reason `unobserved`, every endpoint never checked and unscoped. Server and hydrating client render the same markup.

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

A composable called in a store, a plain module, a timer or an event handler has no component: `onMounted` never runs, so the ref never subscribes and stays the unknown snapshot, and `useNetwork()` without a Reach throws `INVALID_CONFIGURATION`. Outside components, read `network.state.get()` and `subscribe` (see reach-runtime). Source: src/composables/internal/useSelectedValue.ts.

### HIGH: Checking or monitoring in setup

`api.monitor()` called directly in setup also runs on the server and is never released; `api.check()` there runs during server rendering. Monitor in `onMounted` with a release in `onUnmounted`, and check from handlers. Source: docs/vue.md.

### HIGH: Disposing the Reach on unmount

`onUnmounted(() => network.dispose())` breaks the Reach for the whole app, and `start()` after disposal throws `DISPOSED`. The provider releases its own lease; dispose only where the Reach is owned. Source: src/context/ReachProvider.ts.

### MEDIUM: Writing to the ref

The refs are read-only computed refs: assigning `.value` fails to compile and Vue warns at runtime. Change the network through the source, or derive your own state with `computed`. Source: src/composables/useNetwork.ts.

### MEDIUM: Looking up endpoints through `useReach`

`useReach()` returns a computed ref of `{ state, start }` only, so `useReach().value.endpoint("api")` fails to compile. Import the typed handle, `network.endpoint("api")`. Source: src/types/ReachNetwork.ts.

## Completion

- One `ReachProvider` (with `start`, unless the entry file starts the Reach) wraps the app; nothing in a component creates or disposes the Reach.
- Every composable is called from `setup`, and its refs are read in templates or `computed`, never copied.
- Monitors start in `onMounted` and are released in `onUnmounted`; checks run from handlers.
- `vue-tsc` passes on the components that use the composables.
