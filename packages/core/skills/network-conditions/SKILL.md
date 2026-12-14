---
name: network-conditions
description: "Use when deciding what a feature does on the current network with
  @priemskiyyy/reach: requiring Wi-Fi or an unmetered link, writing down what
  happens when the answer is unknown, explaining why a feature waits,
  combining requirements, gating a feature on your API being reachable,
  mixing app settings into the decision, replacing an isOnline flag or
  navigator.onLine, and showing an offline banner. Not for starting the
  runtime (reach-runtime) or running endpoint checks (endpoint-checks)."
metadata:
  purpose: "Teach agents to decide with three-valued conditions and one written choice for unknown per feature, instead of coercing network facts into a single isOnline Boolean."
  type: core
  library: "@priemskiyyy/reach"
  library_version: "0.1.0"
sources:
  - src/utils/all.ts
  - src/utils/any.ts
  - src/utils/not.ts
  - src/utils/createCondition.ts
  - src/types/NetworkRequirements.ts
  - src/types/ConditionState.ts
  - priemskiyyy/reach:docs/conditions.md
  - priemskiyyy/reach:docs/unknown.md
  - priemskiyyy/reach:docs/adapters.md
requires:
  - reach-runtime
---

# Deciding with conditions

Read reach-runtime first: conditions read the state of a Reach that the application owns and starts.

## Rules

- Decide each feature from a condition, and map all three statuses in a table that `satisfies Record<ConditionStatus, …>` (see Write the choice for unknown once per feature).
- Never turn a condition into one Boolean with `=== "met"` or `!== "unmet"`, unless the code says why for that feature (see Write the choice for unknown once per feature).
- Create conditions once, beside the Reach, and import them (see Setup).
- Give every wait on a fact the platform never reports an exit the user controls, and say why with `reasons` (see Say why a feature waits).
- Gate "can we reach our service" on an endpoint's `available`, never on a network fact (see Use an endpoint's availability as a condition).
- To act on a change outside components, read once and then subscribe (see React to a condition outside components).

A condition is an observable `{ status, reasons }`. Its status is met, unmet or unknown. It is derived on read, so it costs nothing until something reads it. It never glitches: every listener sees conditions consistent with the same state. There is no `isOnline`, and a condition never becomes a Boolean on its own, because every source has a way to say `false` that does not mean offline. Where `unknown` goes depends on the feature, so each feature writes that choice down.

## Setup

```ts
// src/conditions.ts
import { all } from "@priemskiyyy/reach";
import { network } from "src/network";

export const unmetered = network.condition({ metered: false });
export const apiAvailable = network.endpoint("api").available;
export const automaticUpload = all(apiAvailable, unmetered);
```

Create conditions once, beside the Reach, and import them where features decide. Reading or subscribing to a condition starts nothing: no source opens and no check runs.

## Core Patterns

### Require facts

Use this when a feature needs particular network facts, such as Wi-Fi or an unmetered link.

```ts
import { network } from "src/network";

const onWifi = network.condition({ connection: "connected", type: "wifi" });
const cheap = network.condition({ metered: false, constrained: false });
const internet = network.condition({ internet: "online" });

console.info(onWifi.get(), cheap.get(), internet.get());
```

| Key           | Required value                      | Fact                      |
| ------------- | ----------------------------------- | ------------------------- |
| `connection`  | `connected` or `disconnected`       | `connection.status`       |
| `internet`    | `online` or `offline`               | `internet.status`         |
| `type`        | a connection type, listed below     | `connection.type`         |
| `metered`     | a Boolean                           | `cost.metered`            |
| `expensive`   | a Boolean                           | `cost.expensive`          |
| `constrained` | a Boolean, the user's low data mode | `preferences.constrained` |
| `saveData`    | a Boolean, the user's data saver    | `preferences.saveData`    |

A `type` requirement takes one connection type: wifi, cellular, ethernet, bluetooth, vpn, wimax, other, none or mixed.

- A requirement names at least one key. An empty one, an unknown key or a cost requirement that is not a Boolean fails to compile.
- Every named fact must hold. A fact that differs makes the condition `unmet`, with a `mismatch` reason on that field.
- A fact that is not current makes it `unknown` with the fact's own reason, for example:
  - `unobserved` or `unsupported`;
  - `source-ambiguous` or `source-unavailable`.
- `unmet` wins over `unknown`: one fact known to differ is enough.

### Write the choice for unknown once per feature

Use this when a feature acts on a condition: decide every status in one table.

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { automaticUpload, apiAvailable } from "src/conditions";

type AutomaticDecision = "back-up" | "wait" | "pause";
type ManualDecision = "upload" | "try" | "refuse";

// Nobody asked for an automatic backup, so an unknown answer waits.
const AUTOMATIC = {
  met: "back-up",
  unknown: "wait",
  unmet: "pause",
} satisfies Record<ConditionStatus, AutomaticDecision>;

// Somebody pressed the button, so an unknown answer is worth a try.
const MANUAL = {
  met: "upload",
  unknown: "try",
  unmet: "refuse",
} satisfies Record<ConditionStatus, ManualDecision>;

export const automaticDecision = () => AUTOMATIC[automaticUpload.get().status];

export const manualDecision = () => MANUAL[apiAvailable.get().status];
```

- A table that `satisfies Record<ConditionStatus, …>` makes every feature answer all three statuses, and a new status would fail to compile.
- Read the status at the moment of the decision, not once at startup.

| The feature is                          | On unknown, usually | Why                                                                 |
| --------------------------------------- | ------------------- | ------------------------------------------------------------------- |
| something the user asked for            | try                 | the request itself is the best evidence, and its failure is visible |
| automatic work that costs the user data | wait, and say why   | nobody asked, and guessing wrong costs them                         |
| automatic work that is cheap            | try                 | a failure costs little and teaches the most                         |
| a banner that says "you are offline"    | show nothing        | unknown is not offline                                              |

### Say why a feature waits

Use this when a feature waits on `unknown` and the user should know why.

```ts
import { unmetered } from "src/conditions";

export const explainWait = () => {
  const { status, reasons } = unmetered.get();

  if (status !== "unknown") {
    return null;
  }

  if (reasons.some(({ code }) => code === "unsupported")) {
    return "This device cannot tell whether the connection is metered.";
  }

  return "Waiting to learn whether the connection is metered.";
};
```

- Each reason is `{ code, field, endpoint }`. `field` is the fact's path, such as `cost.metered`, or `null`. `endpoint` is the endpoint's name, or `null`.
- A wait on a fact this platform never reports needs an exit the user controls, such as a setting that allows any network, or it waits forever.
- `network.capabilities.get()` tells in advance which facts the source can never observe.

### Combine conditions

Use this when a feature needs several requirements, alternatives or a negation.

```ts
import { all, any, not } from "@priemskiyyy/reach";
import { network } from "src/network";

const wired = any(
  network.condition({ type: "wifi" }),
  network.condition({ type: "ethernet" }),
);
const offCellular = not(network.condition({ type: "cellular" }));
const bulkSync = all(network.endpoint("api").available, wired);

console.info(wired.get(), offCellular.get(), bulkSync.get());
```

| Combinator | Met when         | Unmet when         | Otherwise |
| ---------- | ---------------- | ------------------ | --------- |
| `all`      | every one is met | any one is unmet   | unknown   |
| `any`      | any one is met   | every one is unmet | unknown   |
| `not`      | it is unmet      | it is met          | unknown   |

- `all` and `any` take at least one condition by signature.
- The reasons of the deciding inputs carry through, so `all(api, unmetered)` unmet on a metered link says `mismatch` on `cost.metered`.
- `not` keeps `unknown` unknown: negation never turns missing evidence into an answer. A negated met condition is unmet with the reason `negated`.

### Use an endpoint's availability as a condition

Use this when a feature needs your own service, not just a network link.

```ts
import { network } from "src/network";

export const readApi = () => network.endpoint("api").available.get();
```

- `network.endpoint("api").available` is a stable condition. It is `met` while a current check passed, and `unmet` with `endpoint-unavailable` while a current check failed.
- Otherwise it is `unknown`. The reason is `unobserved`, `stale` or `scope-unavailable`, or the check's own reason.
- Reading it never checks the endpoint; see endpoint-checks for what does.
- Its failure is that endpoint's, never the network's.

### Derive a condition from settings with `createCondition`

Use this when a decision mixes network facts with the application's own state, such as a setting.

```ts
// src/uploadSettings.ts
import { createCondition } from "@priemskiyyy/reach";
import type { ObservableValue } from "@priemskiyyy/reach";
import { network } from "src/network";

type UploadSettings = { allowAnyNetwork: boolean };

const listeners = new Set<() => void>();
let settings: UploadSettings = { allowAnyNetwork: false };

export const uploadSettings = {
  get: () => settings,
  subscribe: (listener) => {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  },
} satisfies ObservableValue<UploadSettings>;

export const allowAnyNetwork = (allowed: boolean) => {
  settings = { allowAnyNetwork: allowed };

  for (const listener of [...listeners]) {
    listener();
  }
};

export const uploadAllowed = createCondition({
  sources: { state: network.state, settings: uploadSettings },
  evaluate: ({ state, settings }) => {
    if (settings.allowAnyNetwork) {
      return "met";
    }

    const evidence = state.evidence["cost.metered"];

    if (evidence.status !== "current") {
      return {
        status: "unknown",
        reasons: [
          { code: evidence.reason, field: "cost.metered", endpoint: null },
        ],
      };
    }

    return state.cost.metered === false ? "met" : "unmet";
  },
});
```

- `sources` is a record of observables, and `evaluate` receives their current values under the same names. It returns a status, or a status with reasons.
- `evaluate` runs again only when a source's value changes by `Object.is`, so a source whose `get()` builds a new object on each call makes it run on every read.
- Keep the evaluator pure and synchronous. One that throws makes the condition `unknown` with `evaluation-error`. It reports a `ReachError` with `EVALUATION_ERROR` to `onError`, or rethrows it asynchronously without one. A later valid read recovers.
- A stored preference is policy, not a network fact: it belongs in a custom condition like this one, never in the Reach.

### React to a condition outside components

Use this when a service or the entry file must act when a condition changes.

```ts
import { automaticUpload } from "src/conditions";

// Nobody asked for an automatic upload, so unknown waits and only met starts it.
const runIfMet = (start: () => void) => {
  if (automaticUpload.get().status === "met") {
    start();
  }
};

export const followAutomaticUpload = (start: () => void) => {
  runIfMet(start);

  return automaticUpload.subscribe(() => runIfMet(start));
};
```

- `subscribe` calls back with no arguments on every change of status or reasons, and does not replay, so check once when you subscribe.
- In components, read conditions with the binding's `useCondition`.

## Common Mistakes

### HIGH: Coercing a condition into one Boolean

Wrong:

```ts
import { network } from "src/network";

const unmetered = network.condition({ metered: false });

export const isUnmetered = unmetered.get().status === "met";
export const mayUseData = unmetered.get().status !== "unmet";
```

Correct:

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

const unmetered = network.condition({ metered: false });

const PREFETCH = {
  met: true,
  unknown: false,
  unmet: false,
} satisfies Record<ConditionStatus, boolean>;

export const shouldPrefetch = () => PREFETCH[unmetered.get().status];
```

`=== "met"` silently makes every platform that cannot tell behave as metered, so prefetch never runs on the web, and `!== "unmet"` makes it behave as unmetered, so data is spent on iOS. Both also copy the value once; write the choice per feature, with the status in hand, at the moment of the decision. Source: docs/unknown.md#do-not-coerce.

### HIGH: Requiring a fact the platform never reports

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

With the browser adapter, `{ internet: "online" }` is always `unknown` with `unsupported`, so a feature gated on `met` never runs. `{ metered: false }` is `unknown` everywhere except Android through NetInfo, and no shipped adapter reports `constrained`; for cost, decide `unknown` explicitly and give the user an exit. Source: docs/adapters.md#what-each-one-can-tell.

### HIGH: Reading a link as internet

Wrong:

```ts
import { network } from "src/network";

export const serviceAnswers = network.condition({ connection: "connected" });
```

Correct:

```ts
import { network } from "src/network";

export const serviceAnswers = network.endpoint("api").available;
export const offerReconnect = network.condition({ connection: "disconnected" });
```

`{ connection: "connected" }` says the device has a link, from a browser hint or a native path, and a phone on hotel Wi-Fi is connected while a sign-in page blocks the internet. Use the link as a nudge, such as offering a reconnect, and check an endpoint for whether your service answers. Source: docs/mental-model.md#facts.

### HIGH: An offline banner on unknown

Wrong:

```ts
import { network } from "src/network";

export const showOfflineBanner = () =>
  network.state.get().internet.status !== "online";
```

Correct:

```ts
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

// Unknown is not offline, so only a known disconnection shows the banner.
export const showOfflineBanner = () => disconnected.get().status === "met";
```

The first version says "offline" on every platform that cannot tell. Show the banner only when a condition is met, and show nothing on `unknown`. Source: docs/unknown.md#common-choices.

### HIGH: Treating an endpoint failure as offline

Wrong:

```ts
import { apiAvailable } from "src/conditions";

export const isOffline = () => apiAvailable.get().status === "unmet";
```

Correct:

```ts
import { network } from "src/network";

export const readApiStatus = () => network.endpoint("api").state.get().status;
```

`apiAvailable` unmet means that one endpoint failed its check, and the network can work while the API is down, behind a captive portal, or blocked by CORS or a service worker. Show the endpoint's own state; never flip a network flag from it. Source: docs/troubleshooting.md#why-did-a-failed-api-check-not-mark-the-device-offline.

### HIGH: An evaluator that reads observables it did not declare

Wrong:

```ts
import { createCondition } from "@priemskiyyy/reach";
import { network } from "src/network";
import { uploadSettings } from "src/uploadSettings";

const unmetered = network.condition({ metered: false });

export const uploadAllowed = createCondition({
  sources: { unmetered },
  evaluate: ({ unmetered }) => {
    if (uploadSettings.get().allowAnyNetwork) {
      return "met";
    }

    return unmetered;
  },
});
```

Correct:

```ts
import { createCondition } from "@priemskiyyy/reach";
import { network } from "src/network";
import { uploadSettings } from "src/uploadSettings";

const unmetered = network.condition({ metered: false });

export const uploadAllowed = createCondition({
  sources: { unmetered, settings: uploadSettings },
  evaluate: ({ unmetered, settings }) => {
    if (settings.allowAnyNetwork) {
      return "met";
    }

    return unmetered;
  },
});
```

`createCondition` evaluates again only when a declared source changes, so a store read directly with `get()` is read once and goes stale. Put every observable the evaluator reads in `sources`. Source: src/utils/createCondition.ts.

### MEDIUM: Expecting `not` to answer unknown

`not(unknown)` is `unknown`. "Not on cellular" stays unknown wherever the type is unknown; decide on it like any other condition. Source: src/utils/not.ts.

### MEDIUM: Creating and subscribing to conditions in a hot path

Each `network.condition(…)` call creates a new condition, and subscribing to a fresh one on every call without unsubscribing keeps each one attached to the state. Create conditions once and reuse them. Source: src/utils/Reach.ts.

## Completion

- Search for `=== "met"` and `!== "unmet"`. Each one has a comment saying why that feature reads it that way. If not, replace it with a table that `satisfies Record<ConditionStatus, …>`.
- Search for `network.condition(` inside functions and components. Each call runs once, at module scope. If not, move it beside the Reach.
- Run each feature's tests over `mock.emit({})` and an `unsupported` report (see test-network). Each decision shows its choice for unknown and the reasons. If a case is missing, add tests for `met`, `unmet` and `unknown`.
- On a platform that cannot report a required fact, the feature says why it waits and offers the user an exit. If it waits silently, show `reasons` and add the exit.
