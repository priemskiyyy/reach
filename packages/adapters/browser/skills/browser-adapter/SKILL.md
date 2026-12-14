---
name: browser-adapter
description: "Use when observing the network in a web application with
  @priemskiyyy/reach-browser: browser() and its target option, what it reports
  (navigator.onLine as a connection hint, the Network Information type and
  data saver where present), why internet and cost stay unsupported on the
  web, offline banners, replacing navigator.onLine and online/offline
  listeners, page hide, freeze and back/forward cache gaps, server rendering,
  and network.native's connection object. Not for React Native or Expo
  (netinfo-adapter, expo-network-adapter)."
metadata:
  purpose: "Teach what a browser can and cannot tell, so web code stops treating navigator.onLine as internet, stops requiring facts the web never reports, and checks its own endpoint for whether the service answers."
  type: core
  library: "@priemskiyyy/reach-browser"
  library_version: "0.1.0"
sources:
  - src/browser.ts
  - src/utils/readBrowserObservation.ts
  - src/utils/readConnectionType.ts
  - src/utils/getBrowserCapabilities.ts
  - priemskiyyy/reach:docs/adapters.md
  - priemskiyyy/reach:packages/adapters/browser/README.md
requires:
  - "@priemskiyyy/reach#reach-runtime"
  - "@priemskiyyy/reach#network-conditions"
---

# The browser adapter

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first. `browser()` is the web source: it maps what the page can see onto Reach's facts and claims nothing more. A browser can say it has a link, never that the internet works.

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

Creating the adapter reads nothing; it uses `window` when the runtime opens. Without a `window`, as in a server render, the adapter is unavailable and the runtime runs with every fact `unsupported` for the reason `source-unavailable` instead of failing. Start the Reach on the client.

## Core Patterns

### Know what the web reports

| Fact                   | Source                                      | Basis                  |
| ---------------------- | ------------------------------------------- | ---------------------- |
| `connection.status`    | `navigator.onLine`, `online` and `offline`  | `browser-hint`         |
| `connection.type`      | `navigator.connection.type`, if present     | `browser-hint`         |
| `preferences.saveData` | `navigator.connection.saveData`, if present | `user-data-preference` |

Everything else is `unsupported`, so a condition on it stays `unknown`: `internet.status`, `cost.metered`, `cost.expensive`, `preferences.constrained` and `connection.transports`. Each Network Information property is detected when the session opens; where the browser lacks it, that fact is `unsupported` too, and a type the adapter does not recognize is `unknown`. `network.capabilities.get()` says which ones this browser has.

### Ask your endpoint whether the service answers

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

type Save = "save-now" | "save-and-retry" | "queue";

const SAVE = {
  met: "save-now",
  unknown: "save-and-retry",
  unmet: "queue",
} satisfies Record<ConditionStatus, Save>;

export const howToSave = () =>
  SAVE[network.endpoint("api").available.get().status];
```

On the web, the endpoint is the only evidence that your service is reachable. Someone must check it: hold `monitor()` or call `check()` (see `@priemskiyyy/reach#endpoint-checks`).

### Show an offline banner only on a known disconnection

```ts
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

export const followOfflineBanner = (show: (visible: boolean) => void) => {
  show(disconnected.get().status === "met");

  return disconnected.subscribe(() => {
    show(disconnected.get().status === "met");
  });
};
```

`navigator.onLine` false is the browser's report that it has no link at all, which is worth a banner; `true` proves nothing about the internet. Show the banner on `met` only, and nothing on `unknown`. In components, use the binding's `useCondition` instead of subscribing by hand.

### Page lifecycle

Hiding the page (`pagehide`) and freezing it (`freeze`) are observation gaps: every current fact goes stale and the generation advances, so endpoint results from before the page left are not trusted when it returns. Showing (`pageshow`) and resuming (`resume`) read everything afresh. Pass an `activity` source too (see reach-runtime's activity reference) so monitored endpoints pause while the page is hidden and, with the `foreground` trigger, check again on return.

### Observe another window

`browser({ target })` observes a window you pass, such as an iframe's `contentWindow`, or a jsdom window in tests. The target needs `navigator.onLine`, `addEventListener` and `removeEventListener` for `online`, `offline`, `pagehide` and `pageshow`, and the same on its `document` for `freeze` and `resume`. With a `target`, `available()` is always `true`.

### The native object

`network.native.get()` is `{ connection }`: the page's Network Information object, or `null` where the browser has none, typed with only `type`, `saveData` and its `change` event. Subscribe to `network.native` rather than caching it.

## Common Mistakes

### HIGH: Requiring the internet on the web

Wrong:

```ts
import { network } from "src/network";

export const canSync = network.condition({ internet: "online" });
```

Correct:

```ts
import { network } from "src/network";

export const canSync = network.endpoint("api").available;
```

`internet.status` is unsupported in every browser, so the first condition is `unknown` forever and a feature gated on `met` never runs. Your endpoint is the evidence. Source: src/utils/readBrowserObservation.ts.

### HIGH: Reading `navigator.onLine` beside Reach

A component that reads `navigator.onLine` or listens to `online` and `offline` itself duplicates the adapter, copies a value that goes stale, and skips the page lifecycle gaps. Read `network.condition({ connection: … })` through the binding instead. Source: src/browser.ts.

### HIGH: Treating a connected browser as online

`connection.status` `connected` comes from `navigator.onLine`, which is `true` behind a captive portal and on a local network without an uplink. Use it for nudges such as offering a retry, never as proof that a request will succeed. Source: packages/adapters/browser/README.md#what-it-reports.

### MEDIUM: Inferring the transport from the effective type

`navigator.connection.effectiveType` (`4g`, `3g`) is a speed estimate, not a radio or a transport. The adapter never reads it. Use `network.condition({ type: "cellular" })`, which is `unknown` (with the reason `unsupported`) where the browser does not expose the type. Source: packages/adapters/browser/README.md#what-it-reports.

### MEDIUM: Reading data saver as metered

`saveData` is the user's wish to save data, reported as `preferences.saveData`; it never sets `cost.metered`. A feature that should respect it requires `{ saveData: false }` itself. Source: src/utils/readSaveData.ts.

## Completion

- The Reach uses `browser()` and starts on the client only.
- No condition requires `internet`, `metered`, `expensive` or `constrained` on the web without an explicit `unknown` choice; reachability of your service goes through an endpoint someone checks.
- No component reads `navigator.onLine` or `navigator.connection` directly.
- An offline banner shows only on a met `{ connection: "disconnected" }`.
