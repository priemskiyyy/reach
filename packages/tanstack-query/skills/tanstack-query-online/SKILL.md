---
name: tanstack-query-online
description: "Use when TanStack Query should pause and resume with the
  network through @priemskiyyy/reach-tanstack-query: connecting Reach to
  Query's onlineManager, choosing the condition for a web or native build,
  deciding what Query hears while the network is unknown, and queries that
  stay paused or never pause. Not for writing conditions
  (network-conditions) or checking endpoints (endpoint-checks)."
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

Read `@priemskiyyy/reach#network-conditions` first. `toOnlineEventListener()` turns a condition into the setup function that TanStack Query's `onlineManager.setEventListener` installs, so Query pauses and resumes on the evidence you choose. It imports nothing from Query. Query's retries, caching, focus handling and network modes stay Query's.

## Rules

- Install the listener once, at bootstrap, beside the code that starts the Reach (see Setup).
- Pass a network condition, never an endpoint's `available` (see Choose the condition by platform).
- Use `{ connection: "connected" }` in a browser and `{ internet: "online" }` on native sources (see Choose the condition by platform).
- Choose `unknown: "offline"` only for a condition the platform reports, with the Reach started at bootstrap (see Choose what Query hears while the network is unknown).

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

- Install it once, at bootstrap, beside the code that starts the Reach.
- `setEventListener` replaces the previous setup and runs its cleanup. The bridge cannot restore whatever was installed before it.
- The listener subscribes to the condition and starts nothing: the Reach must be started by its owner.

## What Query hears

| The condition | Query hears                   |
| ------------- | ----------------------------- |
| `met`         | online                        |
| `unmet`       | offline                       |
| `unknown`     | the `unknown` option's choice |

- Online means Query may treat networking as available, not that Reach verified the internet.
- The listener subscribes before it reads, never publishes the same Boolean twice, and publishes nothing after its cleanup.

## Core Patterns

### Choose the condition by platform

Use this when the app has a web build and a native build, such as an Expo app.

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

- Choose once at bootstrap by `Platform.OS`. A web-only app installs the browser condition from Setup.
- In a browser, `internet` is unsupported, so `{ internet: "online" }` is always `unknown`. The default then keeps Query online even while the browser reports no link, while `{ connection: "connected" }` lets the browser's offline hint pause Query.
- On native sources, `{ internet: "online" }` is unmet on a native report of no path. It is `unknown` for an ambiguous reachability, which the default treats as online.

### Choose what Query hears while the network is unknown

Use this when the default, online on unknown, is wrong for the app.

```ts
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { network } from "src/network";

onlineManager.setEventListener(
  toOnlineEventListener(network.condition({ connection: "connected" }), {
    unknown: "preserve",
  }),
);
```

| `unknown`          | Query hears while the condition is unknown                      |
| ------------------ | --------------------------------------------------------------- |
| `online` (default) | online: Query may attempt requests                              |
| `offline`          | offline: Query pauses                                           |
| `preserve`         | nothing, at setup either: the manager keeps what it already has |

- `preserve` keeps the manager's last answer while the condition is unknown, so a moment of unknown during a change does not flip Query.
- `offline` pauses every query until the condition is known, including before the Reach's source first reports.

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

Wrong:

```ts
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { network } from "src/network";

onlineManager.setEventListener(
  toOnlineEventListener(network.condition({ internet: "online" }), {
    unknown: "offline",
  }),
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

In a browser the first version pauses Query forever, because the internet fact is unsupported there. The same choice also pauses every query until the Reach starts and its source reports, because every condition is `unknown` with `unobserved` before then. Use `offline` only for a condition the platform reports, with the Reach started at bootstrap. Source: src/utils/readOnline.ts.

### HIGH: Installing it in a component

Wrong:

```tsx
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { useEffect } from "react";
import { network } from "src/network";

export const OnlineBridge = () => {
  useEffect(() => {
    onlineManager.setEventListener(
      toOnlineEventListener(network.condition({ connection: "connected" })),
    );
  }, []);

  return null;
};
```

Correct:

```ts
// src/query.ts
import { toOnlineEventListener } from "@priemskiyyy/reach-tanstack-query";
import { onlineManager } from "@tanstack/query-core";
import { network } from "src/network";

onlineManager.setEventListener(
  toOnlineEventListener(network.condition({ connection: "connected" })),
);
```

An effect that calls `onlineManager.setEventListener` installs again on every mount, and its unmount does not restore Query's own listener. Install once at bootstrap. Source: docs/tanstack-query.md.

### MEDIUM: Expecting the listener to start the Reach

The listener only subscribes. Without a started Reach, every condition stays `unknown`, so Query hears the `unknown` choice indefinitely. Start the Reach in the entry file or through the binding's provider. Source: src/toOnlineEventListener.ts.

## Completion

- Search for `setEventListener(`. It runs once, at bootstrap, after the Reach is created and with something starting it. If it runs in a component, move it to the bootstrap module.
- Read the condition it receives. It is a network condition, never an endpoint's `available`: `{ connection: "connected" }` in a browser, `{ internet: "online" }` on native sources. If not, replace it as in Choose the condition by platform.
- Search for `unknown: "offline"`. Each use is for a condition the platform can report. If not, drop the option or switch the condition.
- Turn the network off in the browser's developer tools or on the device. Queries pause, and they resume when it comes back. If they never pause or never resume, check the condition and the `unknown` choice.
