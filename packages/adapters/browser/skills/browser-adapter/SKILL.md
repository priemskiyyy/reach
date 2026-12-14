---
name: browser-adapter
description: "Use when observing the network in a web app with
  @priemskiyyy/reach-browser: what a browser can and cannot tell, replacing
  navigator.onLine and online and offline listeners, showing an offline
  banner, learning whether your service answers, pages that are hidden,
  frozen or restored from the back-forward cache, server rendering, and
  observing an iframe or a test window. Not for React Native or Expo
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

## Rules

- Ask your own endpoint whether the service answers, and never require `internet` on the web (see Ask your endpoint whether the service answers).
- Show an offline banner only on a met `{ connection: "disconnected" }`, and nothing on unknown (see Show an offline banner only on a known disconnection).
- Read connection facts through Reach, never through `navigator.onLine` or your own `online` listeners (see What the web reports).
- Start the Reach on the client only (see Setup).
- Pass an activity source, so monitored endpoints pause while the page is hidden (see Trust nothing from before the page left).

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

- Creating the adapter reads nothing. It uses `window` when the runtime opens.
- Without a `window`, as in a server render, the adapter is unavailable. The runtime then runs with every fact `unsupported` for the reason `source-unavailable` instead of failing.
- Start the Reach on the client.

## What the web reports

| Fact                   | Source                                      | Basis                  |
| ---------------------- | ------------------------------------------- | ---------------------- |
| `connection.status`    | `navigator.onLine`, `online` and `offline`  | `browser-hint`         |
| `connection.type`      | `navigator.connection.type`, if present     | `browser-hint`         |
| `preferences.saveData` | `navigator.connection.saveData`, if present | `user-data-preference` |

Everything else is `unsupported`, so a condition on it stays `unknown`:

- `internet.status`;
- `cost.metered` and `cost.expensive`;
- `preferences.constrained`;
- `connection.transports`.

Each Network Information property is detected when the session opens. Where the browser lacks it, that fact is `unsupported` too, and a type the adapter does not recognize is `unknown`. `network.capabilities.get()` says which ones this browser has.

## Core Patterns

### Ask your endpoint whether the service answers

Use this when a feature needs your service, such as saving.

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

- On the web, the endpoint is the only evidence that your service is reachable.
- Someone must check it: hold `monitor()` or call `check()` (see `@priemskiyyy/reach#endpoint-checks`).

### Show an offline banner only on a known disconnection

Use this when the app tells the user they are offline.

```ts
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

// Unknown is not offline, so only a known disconnection shows the banner.
export const followOfflineBanner = (show: (visible: boolean) => void) => {
  show(disconnected.get().status === "met");

  return disconnected.subscribe(() => {
    show(disconnected.get().status === "met");
  });
};
```

- `navigator.onLine` false is the browser's report that it has no link at all, which is worth a banner. `true` proves nothing about the internet.
- Show the banner on `met` only, and nothing on `unknown`.
- In components, use the binding's `useCondition` instead of subscribing by hand.

### Trust nothing from before the page left

Use this when endpoints are monitored, or a decision must not use results from before the page was hidden.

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

- Hiding the page (`pagehide`) and freezing it (`freeze`) are observation gaps. Every current fact goes stale and the generation advances, so endpoint results from before the page left are not trusted when it returns.
- Showing the page (`pageshow`) and resuming it (`resume`) read everything afresh.
- The activity source pauses monitored endpoints while the page is hidden. With the `foreground` trigger, they check again on return; see reach-runtime's activity reference.

### Observe another window

Use this when the network to observe belongs to an iframe, or to a jsdom window in tests.

```ts
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

export const createFrameNetwork = (frame: HTMLIFrameElement) => {
  const target = frame.contentWindow;

  if (target === null) {
    return null;
  }

  return new Reach({ adapter: browser({ target }) });
};
```

- `browser({ target })` observes the window you pass, and `available()` is then always `true`.
- The target needs `navigator.onLine`, `addEventListener` and `removeEventListener`. It must deliver these events:
  - on the window: online, offline, pagehide and pageshow;
  - on its `document`: freeze and resume.

### Read the page's Network Information object

Use this when a feature needs a Network Information detail that Reach does not model.

```ts
import { network } from "src/network";

export const stopFollowingConnection = network.native.subscribe(() => {
  console.info(network.native.get()?.connection?.type);
});
```

- `network.native.get()` is `{ connection }`: the page's Network Information object, or `null` where the browser has none.
- It is typed with only `type`, `saveData` and its `change` event.
- Subscribe to `network.native` rather than caching it.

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

Wrong:

```ts
export const followOnline = (show: (online: boolean) => void) => {
  const update = () => show(navigator.onLine);

  update();
  window.addEventListener("online", update);
  window.addEventListener("offline", update);
};
```

Correct:

```ts
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

// Unknown is not offline, so only a known disconnection counts.
export const followOffline = (show: (offline: boolean) => void) => {
  show(disconnected.get().status === "met");

  return disconnected.subscribe(() => {
    show(disconnected.get().status === "met");
  });
};
```

Code that reads `navigator.onLine` or listens to `online` and `offline` itself duplicates the adapter, copies a value that goes stale, and skips the page lifecycle gaps. Read `network.condition({ connection: … })` instead, through the binding in components. Source: src/browser.ts.

### HIGH: Treating a connected browser as online

Wrong:

```ts
import { network } from "src/network";

export const canUpload = () =>
  network.state.get().connection.status === "connected";
```

Correct:

```ts
import { network } from "src/network";

const connected = network.condition({ connection: "connected" });

// A link is worth offering a retry; whether an upload works is the endpoint's answer.
export const shouldOfferRetry = () => connected.get().status === "met";
export const readUploadReach = () =>
  network.endpoint("api").available.get().status;
```

A connected `connection.status` comes from `navigator.onLine`. That is true behind a captive portal and on a local network without an uplink. Use it for nudges such as offering a retry, never as proof that a request will succeed. Source: packages/adapters/browser/README.md#what-it-reports.

### MEDIUM: Inferring the transport from the effective type

`navigator.connection.effectiveType` (`4g`, `3g`) is a speed estimate, not a radio or a transport. The adapter never reads it. Use `network.condition({ type: "cellular" })`, which is `unknown` (with the reason `unsupported`) where the browser does not expose the type. Source: packages/adapters/browser/README.md#what-it-reports.

### MEDIUM: Reading data saver as metered

`saveData` is the user's wish to save data, reported as `preferences.saveData`; it never sets `cost.metered`. A feature that should respect it requires `{ saveData: false }` itself. Source: src/utils/readSaveData.ts.

## Completion

- Search for `browser(`. The Reach uses it once and starts on the client only. If it starts during a server render, guard the start with `typeof window`.
- Search for conditions on internet, metered, expensive and constrained. Each has an explicit choice for `unknown`, and reachability of your service goes through an endpoint someone checks. If not, switch to the endpoint's `available` or map `unknown`.
- Search for `navigator.onLine` and `navigator.connection`. No component reads them. If one does, read a condition instead.
- Go offline in the browser's developer tools. The banner shows only then, and never on `unknown`. If it shows on unknown, require `{ connection: "disconnected" }` to be met.
