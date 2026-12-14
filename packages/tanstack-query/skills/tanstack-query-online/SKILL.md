---
name: tanstack-query-online
description: "Use when driving TanStack Query's onlineManager from Reach with
  @priemskiyyy/reach-tanstack-query: toOnlineEventListener(condition, {
  unknown }) installed once with onlineManager.setEventListener, choosing the
  condition per platform (internet on native, connection in a browser), the
  online, offline and preserve choices for unknown, why an endpoint condition
  must not pause Query, and paused queries that never resume. Not for
  writing conditions (network-conditions) or checking endpoints
  (endpoint-checks)."
metadata:
  purpose: "Teach a one-time bootstrap that feeds a network condition, never an endpoint, to TanStack Query's online manager with a deliberate choice for unknown, so Query neither pauses forever nor ignores a known disconnection."
  type: composition
  library: "@priemskiyyy/reach-tanstack-query"
  library_version: "0.1.0"
sources:
  - src/toOnlineEventListener.ts
  - src/types/OnlineEventListenerOptions.ts
  - src/utils/readOnline.ts
  - priemskiyyy/reach:docs/tanstack-query.md
  - priemskiyyy/reach:docs/unknown.md
requires:
  - "@priemskiyyy/reach#network-conditions"
---

# TanStack Query's online manager

Read `@priemskiyyy/reach#network-conditions` first. `toOnlineEventListener()` turns a condition into the setup function TanStack Query's `onlineManager.setEventListener` installs, so Query pauses and resumes on the evidence you choose. It imports nothing from Query, and Query's retries, caching, focus handling and network modes stay Query's.

## Setup

```ts
// src/query.ts
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { network } from "src/network";

onlineManager.setEventListener(
  toOnlineEventListener(network.condition({ connection: "connected" })),
);
```

Install it once, at bootstrap, beside the code that starts the Reach. `setEventListener` replaces the previous setup and runs its cleanup; the bridge cannot restore whatever was installed before it. The listener subscribes to the condition and starts nothing: the Reach must be started by its owner.

## Core Patterns

### What Query hears

| The condition | Query hears                   |
| ------------- | ----------------------------- |
| `met`         | online                        |
| `unmet`       | offline                       |
| `unknown`     | the `unknown` option's choice |

| `unknown`          | Means                                                                |
| ------------------ | -------------------------------------------------------------------- |
| `online` (default) | Query may attempt requests                                           |
| `offline`          | Query pauses                                                         |
| `preserve`         | nothing is published, at setup either: the manager keeps what it has |

Online means Query may treat networking as available, not that Reach verified the internet. The listener subscribes before it reads, never publishes the same Boolean twice, and publishes nothing after its cleanup.

### Choose the condition by platform

```ts
// src/query.ts
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { Platform } from "react-native";
import { network } from "src/network";

const online =
  Platform.OS === "web"
    ? network.condition({ connection: "connected" })
    : network.condition({ internet: "online" });

onlineManager.setEventListener(toOnlineEventListener(online));
```

An app with a web and a native build, such as an Expo app, chooses once at bootstrap by `Platform.OS`; a web-only app installs the browser condition from Setup. In a browser, `internet` is unsupported, so `{ internet: "online" }` is always `unknown` and the default keeps Query online even while the browser reports no link. `{ connection: "connected" }` lets the browser's offline hint pause Query. On native sources, `{ internet: "online" }` is unmet on a native report of no path and `unknown` for an ambiguous reachability, which the default treats as online.

## Common Mistakes

### HIGH: Passing an endpoint's availability

Wrong:

```ts
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { network } from "src/network";

onlineManager.setEventListener(
  toOnlineEventListener(network.endpoint("api").available),
);
```

Correct:

```ts
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { network } from "src/network";

onlineManager.setEventListener(
  toOnlineEventListener(network.condition({ connection: "connected" })),
);
```

One API's failed check pauses every query, including the requests to other services and the one that would find the API recovered. A monitor never retries a failure, so Query stays paused until a later check passes or the result goes stale. Show the endpoint's state where it matters instead. Source: docs/tanstack-query.md#do-not-pass-an-endpoint.

### HIGH: `unknown: "offline"` on a fact that is never known

`toOnlineEventListener(network.condition({ internet: "online" }), { unknown: "offline" })` in a browser pauses Query forever: the fact is unsupported. The same choice also pauses every query until the Reach starts and its source reports, because every condition is `unknown` with `unobserved` before then. Use `offline` only for a condition the platform reports, with the Reach started at bootstrap. Source: src/utils/readOnline.ts.

### HIGH: Installing it in a component

An effect that calls `onlineManager.setEventListener` installs again on every mount, and its unmount does not restore Query's own listener. Install once at bootstrap. Source: docs/tanstack-query.md.

### MEDIUM: Expecting the listener to start the Reach

The listener only subscribes. Without a started Reach, every condition stays `unknown`, so Query hears the `unknown` choice indefinitely. Start the Reach in the entry file or through the binding's provider. Source: src/toOnlineEventListener.ts.

## Completion

- `onlineManager.setEventListener(toOnlineEventListener(…))` runs once at bootstrap, after the Reach is created and with something starting it.
- The condition is a network condition, never an endpoint's `available`: `{ connection: "connected" }` in a browser, `{ internet: "online" }` on native sources.
- An `unknown: "offline"` choice is used only for a condition the platform can report.
