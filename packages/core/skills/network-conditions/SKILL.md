---
name: network-conditions
description: "Use when deciding what a feature does from network evidence with
  Reach (@priemskiyyy/reach): network.condition({ connection, internet, type,
  metered, expensive, constrained, saveData }), the met, unmet and unknown
  statuses and their reasons, all, any and not, createCondition over network
  state and application settings, an endpoint's available condition,
  replacing an isOnline flag or navigator.onLine check, offline banners,
  automatic versus user-requested work, and facts a platform never reports.
  Not for the runtime lifecycle (reach-runtime) or running endpoint checks
  (endpoint-checks)."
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

A condition is an observable `{ status, reasons }`, where `status` is `met`, `unmet` or `unknown`. It is derived on read, so it costs nothing until something reads it, and it never glitches: every listener sees conditions consistent with the same state. There is no `isOnline` and a condition never becomes a Boolean on its own, because every source has a way to say `false` that does not mean offline. Where `unknown` goes depends on the feature, so each feature writes that choice down.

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

```ts
import { network } from "src/network";

const onWifi = network.condition({ connection: "connected", type: "wifi" });
const cheap = network.condition({ metered: false, constrained: false });
const internet = network.condition({ internet: "online" });

console.info(onWifi.get(), cheap.get(), internet.get());
```

| Key           | Required value                                                                          | Fact                      |
| ------------- | --------------------------------------------------------------------------------------- | ------------------------- |
| `connection`  | `connected` or `disconnected`                                                           | `connection.status`       |
| `internet`    | `online` or `offline`                                                                   | `internet.status`         |
| `type`        | `wifi`, `cellular`, `ethernet`, `bluetooth`, `vpn`, `wimax`, `other`, `none` or `mixed` | `connection.type`         |
| `metered`     | a Boolean                                                                               | `cost.metered`            |
| `expensive`   | a Boolean                                                                               | `cost.expensive`          |
| `constrained` | a Boolean, the user's low data mode                                                     | `preferences.constrained` |
| `saveData`    | a Boolean, the user's data saver                                                        | `preferences.saveData`    |

A requirement names at least one key; an empty one, an unknown key or a non-Boolean cost requirement fails to compile. Every named fact must hold. A fact that differs makes the condition `unmet` with a `mismatch` reason on that field. A fact that is not current makes it `unknown` with the fact's own reason: `unobserved`, `unsupported`, `source-ambiguous`, `source-unavailable` and so on. `unmet` wins over `unknown`: one fact known to differ is enough.

### Write the choice for unknown once per feature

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

A table that `satisfies Record<ConditionStatus, …>` makes every feature answer all three statuses, and a new status would fail to compile. Usual choices:

| The feature is                          | On unknown, usually | Why                                                                 |
| --------------------------------------- | ------------------- | ------------------------------------------------------------------- |
| something the user asked for            | try                 | the request itself is the best evidence, and its failure is visible |
| automatic work that costs the user data | wait, and say why   | nobody asked, and guessing wrong costs them                         |
| automatic work that is cheap            | try                 | a failure costs little and teaches the most                         |
| a banner that says "you are offline"    | show nothing        | unknown is not offline                                              |

### Say why a feature waits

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

Each reason is `{ code, field, endpoint }`: `field` is the fact's path, such as `cost.metered`, or `null`, and `endpoint` is the endpoint's name or `null`. A wait on a fact this platform never reports needs an exit the user controls, such as a setting that allows any network, or it waits forever. `network.capabilities.get()` tells in advance which facts the source can never observe.

### Combine conditions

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

| Combinator | `met` when       | `unmet` when       | otherwise |
| ---------- | ---------------- | ------------------ | --------- |
| `all`      | every one is met | any one is unmet   | `unknown` |
| `any`      | any one is met   | every one is unmet | `unknown` |
| `not`      | it is unmet      | it is met          | `unknown` |

`all` and `any` take at least one condition by signature. The reasons of the deciding inputs carry through, so `all(api, unmetered)` unmet on a metered link says `mismatch` on `cost.metered`. `not` keeps `unknown` unknown: negation never turns missing evidence into an answer, and a negated met condition is unmet with the reason `negated`.

### Use an endpoint's availability as a condition

`network.endpoint("api").available` is a stable condition: `met` while a current check passed, `unmet` with `endpoint-unavailable` while a current check failed, and `unknown` otherwise, with `unobserved`, `stale`, `scope-unavailable` or the check's own reason. Reading it never checks the endpoint; see endpoint-checks for what does. Its failure is that endpoint's, never the network's.

### Derive a condition from settings with `createCondition`

```ts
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

`sources` is a record of observables; `evaluate` receives their current values under the same names and returns a status, or a status with reasons. It runs again only when a source's value changes by `Object.is`, so a source whose `get()` builds a new object on each call makes it run on every read. Keep the evaluator pure and synchronous. One that throws makes the condition `unknown` with `evaluation-error`, reports a `ReachError` with `EVALUATION_ERROR` to `onError` (or rethrows it asynchronously without one), and a later valid read recovers. A stored preference is policy, not a network fact: it belongs in a custom condition like this one, never in the Reach.

### Read a condition outside components

```ts
import { automaticUpload } from "src/conditions";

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

`subscribe` calls back with no arguments on every change of status or reasons and does not replay, so check once when you subscribe. In components, read conditions with the binding's `useCondition`.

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

`=== "met"` silently makes every platform that cannot tell behave as metered (prefetch never runs on the web), and `!== "unmet"` makes it behave as unmetered (data is spent on iOS). Both also copy the value once. Write the choice per feature, with the status in hand, at the moment of the decision. Source: docs/unknown.md#do-not-coerce.

### HIGH: Requiring a fact the platform never reports

`network.condition({ internet: "online" })` with the browser adapter is always `unknown` with `unsupported`, because a browser cannot tell whether the internet works; `{ metered: false }` is `unknown` everywhere except Android through NetInfo, and `constrained` is never reported by the shipped adapters. A feature gated on `met` there never runs. For "can we reach our service", use the endpoint's `available`; for cost, decide `unknown` explicitly and give the user an exit. Source: docs/adapters.md#what-each-one-can-tell.

### HIGH: Reading a link as internet

`{ connection: "connected" }` says the device has a link, from a browser hint or a native path. A phone on hotel Wi-Fi is connected while a sign-in page blocks the internet. Use it as a nudge, such as offering a reconnect; check an endpoint for whether your service answers. Source: docs/mental-model.md#facts.

### HIGH: An offline banner on unknown

Wrong: `state.internet.status !== "online"` shows "offline" on every platform that cannot tell. Show the banner only when a condition is met, such as `network.condition({ connection: "disconnected" })`, and show nothing on `unknown`. Source: docs/unknown.md#common-choices.

### HIGH: Treating an endpoint failure as offline

`apiAvailable` unmet means that one endpoint failed its check. The network can work while the API is down, behind a captive portal, or blocked by CORS or a service worker. Show the endpoint's own state; never flip a network flag from it. Source: docs/troubleshooting.md#why-did-a-failed-api-check-not-mark-the-device-offline.

### HIGH: An evaluator that reads observables it did not declare

`createCondition` re-evaluates only when a declared source changes. An evaluator that calls `otherStore.get()` directly reads it once and goes stale. Put every observable it reads in `sources`. Source: src/utils/createCondition.ts.

### MEDIUM: Expecting `not` to answer unknown

`not(unknown)` is `unknown`. "Not on cellular" stays unknown wherever the type is unknown; decide on it like any other condition. Source: src/utils/not.ts.

### MEDIUM: Creating and subscribing to conditions in a hot path

Each `network.condition(…)` call creates a new condition. Subscribing to a fresh one on every call without unsubscribing keeps each one attached to the state. Create conditions once and reuse them. Source: src/utils/Reach.ts.

## Completion

- Every feature that depends on the network reads a condition and maps all three statuses, through a `Record<ConditionStatus, …>` or explicit branches.
- No code compares a condition with `=== "met"` or `!== "unmet"` without a written reason for that platform.
- Waits on facts the platform cannot report have a user exit, and `reasons` explain them.
- Tests cover `unknown` for each feature (see test-network).
