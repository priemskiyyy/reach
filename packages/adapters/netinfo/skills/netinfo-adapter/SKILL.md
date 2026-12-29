---
name: netinfo-adapter
description: "Use when observing the network in a React Native or Expo app
  through NetInfo with @priemskiyyy/reach-netinfo: setting it up, what
  NetInfo's answers mean, why a failed reachability check is not offline,
  metering that only Android reports, configuring and refreshing NetInfo, a
  web build of the app, and replacing useNetInfo or NetInfo listeners. Not
  for Expo Network (expo-network-adapter) or the activity source
  (reach-runtime)."
metadata:
  purpose: "Teach the conservative NetInfo mapping, so React Native code stops treating isInternetReachable false as offline, stops reading NetInfo beside Reach, and decides on unknown for the facts NetInfo cannot report."
  type: core
  library: "@priemskiyyy/reach-netinfo"
  library_version: "0.2.0"
sources:
  - src/netInfo.ts
  - src/utils/readNetInfoStatus.ts
  - src/utils/readNetInfoInternet.ts
  - src/utils/readNetInfoMetered.ts
  - src/utils/getNetInfoCapabilities.ts
  - priemskiyyy/reach:docs/adapters.md
  - priemskiyyy/reach:docs/react-native.md
  - priemskiyyy/reach:packages/adapters/netinfo/README.md
requires:
  - "@priemskiyyy/reach#reach-runtime"
  - "@priemskiyyy/reach#network-conditions"
---

# The NetInfo adapter

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first. `netInfo()` maps NetInfo's reports onto Reach's facts conservatively: an ambiguous answer stays `unknown` instead of becoming offline.

## Rules

- Pass NetInfo's module, `Platform.OS` and the state of a Pulse as the activity source (see Setup).
- Decide from conditions, never from `useNetInfo` or NetInfo listeners beside the Reach (see Decide from conditions, not from NetInfo).
- Read `isInternetReachable: false` as unknown, never as offline (see What NetInfo's answers become).
- Map unknown explicitly for metering and low data mode in every feature (see Decide from conditions, not from NetInfo).
- Configure NetInfo before the Reach starts (see Configure and refresh NetInfo).
- Use the browser adapter on a web build (see Choose the adapter on a web build).

## Setup

```ts
// src/pulse.ts
import { Pulse } from "@priemskiyyy/pulse";
import { browser } from "@priemskiyyy/pulse/browser";
import { reactNative } from "@priemskiyyy/pulse/react-native";
import { AppState, Platform } from "react-native";

export const pulse = new Pulse({
  adapter:
    Platform.OS === "web"
      ? browser()
      : reactNative({ appState: AppState, platform: Platform.OS }),
});

pulse.start();
```

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";
import { pulse } from "src/pulse";

export const network = new Reach({
  adapter: netInfo({ sdk: NetInfo, platform: Platform.OS }),
  activity: pulse.state,
});
```

The Pulse reads React Native's `AppState`, so endpoint checks follow the app's foreground. It is a package of its own, `@priemskiyyy/pulse`; see reach-runtime's activity reference. Start the Reach in the entry file, after any `NetInfo.configure` (see Configure and refresh NetInfo).

| Option     | Default    | Means                                                                               |
| ---------- | ---------- | ----------------------------------------------------------------------------------- |
| `sdk`      | required   | NetInfo's default export; the adapter never imports it                              |
| `platform` | required   | `Platform.OS`; only `ios` and `android` are mapped                                  |
| `internet` | `reported` | `ignore` leaves NetInfo's reachability out: `internet.status` becomes `unsupported` |

- Anywhere but iOS and Android, the web included, the adapter is unavailable. The runtime then runs with every fact `unsupported` for the reason `source-unavailable`.
- The adapter borrows the module you pass and never calls `configure`: NetInfo's configuration is global and yours.

## What NetInfo's answers become

| NetInfo reports                                                | Reach reads                                                             |
| -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| a known type and `isConnected: true`                           | `connected`, with that type, on `native-path`                           |
| `type: "none"` and `isConnected: false`                        | `disconnected`, type `none`, and internet `offline` on `native-path`    |
| `isInternetReachable: true`                                    | internet `online` on `provider-report`, never verified by Reach         |
| `isInternetReachable: false` while connected                   | internet `unknown`, `source-ambiguous`                                  |
| `isInternetReachable: null`                                    | internet `unknown`                                                      |
| an unknown type                                                | connection `unknown`                                                    |
| `isConnected: false` without `none`, or `none` without `false` | connection `unknown`, `source-ambiguous`                                |
| Android `details.isConnectionExpensive`                        | `metered` on `native-metering`                                          |
| iOS                                                            | `metered` unsupported: iOS derives the flag from the cellular transport |

These facts are always unsupported, so a condition requiring them stays `unknown` on every NetInfo device:

- `connection.transports`;
- `cost.expensive`;
- `preferences.constrained` and `preferences.saveData`.

## Core Patterns

### Decide from conditions, not from NetInfo

Use this when a feature depends on the link, its type or its cost.

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

type Prefetch = "prefetch" | "skip";

const unmeteredLink = network.condition({
  connection: "connected",
  metered: false,
});

// iOS never reports metering, so unknown skips the prefetch everywhere it cannot tell.
const PREFETCH = {
  met: "prefetch",
  unknown: "skip",
  unmet: "skip",
} satisfies Record<ConditionStatus, Prefetch>;

export const shouldPrefetch = () => PREFETCH[unmeteredLink.get().status];
```

- A condition carries the reason with it: `unsupported` on iOS, `mismatch` on a metered Android link. The same code is right on both platforms.
- In components, read it with `useCondition` from `@priemskiyyy/reach-react`.

### Configure and refresh NetInfo

Use this when the app sets NetInfo's reachability options or needs a fresh read.

```ts
// src/main.ts
import NetInfo from "@react-native-community/netinfo";
import { network } from "src/network";

NetInfo.configure({ reachabilityUrl: "https://api.example.com/health" });
network.start();

export const confirmNetwork = () => network.refresh();
```

- `network.refresh()` calls `NetInfo.refresh()` and reports what it read.
- NetInfo keeps sending its own reachability requests whatever Reach reads. Configure them with `NetInfo.configure` before the Reach starts.
- If you later reconfigure NetInfo in a way that drops its listeners, restart the runtime: release every lease, then start again.

### Choose the adapter on a web build

Use this when the React Native app also runs on the web.

```ts
import { Reach } from "@priemskiyyy/reach";
import type { NetworkAdapter } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";
import { pulse } from "src/pulse";

const adapter: NetworkAdapter<unknown> =
  Platform.OS === "web"
    ? browser()
    : netInfo({ sdk: NetInfo, platform: Platform.OS });

export const network = new Reach({ adapter, activity: pulse.state });
```

- NetInfo's web module reads the browser under other names, and the adapter is unavailable there by design.
- The Pulse of `src/pulse.ts` chooses by platform too (see Setup). `reactNative()` alone stays `unknown` on the web without an error, and no automatic check runs.
- The adapter type is widened to `NetworkAdapter<unknown>`, because the two adapters borrow different native objects.

### Read the NetInfo module through `network.native`

Use this when a feature needs a NetInfo detail that Reach does not model.

```ts
import { network } from "src/network";

export const stopFollowingNetInfo = network.native.subscribe(() => {
  console.info("NetInfo module", network.native.get());
});
```

- `network.native.get()` is the NetInfo module you passed.
- Releasing a session removes only the adapter's own listener; other NetInfo listeners in your app stay.

## Common Mistakes

### CRITICAL: Treating a false reachability as offline

Wrong:

```ts
import { useNetInfo } from "@react-native-community/netinfo";

export const useIsOffline = () => {
  const { isInternetReachable } = useNetInfo();

  return isInternetReachable === false;
};
```

Correct:

```ts
import { useCondition } from "@priemskiyyy/reach-react";
import { network } from "src/network";

const noPath = network.condition({ connection: "disconnected" });

// Unknown is not offline, so only a known disconnection counts.
export const useIsOffline = () =>
  useCondition(noPath, ({ status }) => status === "met");
```

NetInfo reports `isInternetReachable: false` after its own reachability request failed or was skipped, while the device has a working path. Reach reads that as `unknown` with `source-ambiguous`; only a native report of no path is offline. Source: src/utils/readNetInfoInternet.ts.

### HIGH: Reading NetInfo beside Reach

Wrong:

```ts
import NetInfo from "@react-native-community/netinfo";

export const followConnection = (show: (connected: boolean) => void) =>
  NetInfo.addEventListener(({ isConnected }) => {
    show(isConnected === true);
  });
```

Correct:

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

const connected = network.condition({ connection: "connected" });

export const followConnection = (show: (status: ConditionStatus) => void) => {
  show(connected.get().status);

  return connected.subscribe(() => {
    show(connected.get().status);
  });
};
```

`useNetInfo()`, `NetInfo.fetch()` or `NetInfo.addEventListener` next to a Reach gives the app two models of the network that disagree on every ambiguous answer. Read facts and conditions from the Reach, and endpoints for whether your service answers. Source: docs/adapters.md#what-the-table-means-for-you.

### HIGH: Expecting metering on iOS

Wrong:

```ts
import { network } from "src/network";

const unmetered = network.condition({ metered: false });

export const shouldBackUp = () => unmetered.get().status === "met";
```

Correct:

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

type Backup = "back-up" | "ask" | "wait";

const unmetered = network.condition({ metered: false });

// iOS never reports metering, so unknown asks the user instead of waiting forever.
const BACKUP = {
  met: "back-up",
  unknown: "ask",
  unmet: "wait",
} satisfies Record<ConditionStatus, Backup>;

export const backupDecision = () => BACKUP[unmetered.get().status];
```

`{ metered: false }` is `unknown` with `unsupported` on iOS through NetInfo, always, so a feature gated on `met` never runs on iPhones. Decide `unknown` per feature, and give the user an exit such as "allow any network". Source: src/utils/getNetInfoCapabilities.ts.

### HIGH: Omitting the activity source

Wrong:

```ts
import { Reach } from "@priemskiyyy/reach";
import { http } from "@priemskiyyy/reach-http";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";
import { client } from "src/client";

export const network = new Reach({
  adapter: netInfo({ sdk: NetInfo, platform: Platform.OS }),
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      staleAfter: 30_000,
      monitoring: { interval: 15_000 },
    }),
  },
});
```

Correct:

```ts
import { Reach } from "@priemskiyyy/reach";
import { http } from "@priemskiyyy/reach-http";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";
import { client } from "src/client";
import { pulse } from "src/pulse";

export const network = new Reach({
  adapter: netInfo({ sdk: NetInfo, platform: Platform.OS }),
  activity: pulse.state,
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      staleAfter: 30_000,
      monitoring: { interval: 15_000 },
    }),
  },
});
```

Without `activity`, Reach treats the app as always in the foreground. A network change in the background still triggers monitored checks, and a return to the foreground is not a gap. An `interval` or the `foreground` trigger throws `INVALID_CONFIGURATION` at construction. Source: docs/react-native.md#pulse-as-the-activity-source.

### MEDIUM: Expecting `internet: "ignore"` to stop NetInfo's requests

It changes what Reach reads, not what NetInfo does. Turn NetInfo's reachability requests off with `NetInfo.configure`. Source: packages/adapters/netinfo/README.md#options.

### MEDIUM: Requiring low data mode

`{ constrained: false }` can never be met through NetInfo: the fact is unsupported. Leave it out or decide `unknown`. Source: src/utils/readNetInfoObservation.ts.

## Completion

- Read `src/network.ts`. The Reach uses `netInfo({ sdk: NetInfo, platform: Platform.OS })` with `activity: pulse.state`, and the browser adapter on a web build. If the activity source is missing, add it from reach-runtime's activity reference.
- Search for `useNetInfo`, `NetInfo.fetch` and `isInternetReachable`. None is read beside the Reach. If one is, replace it with a condition.
- Each feature that depends on metering or low data mode maps `unknown` explicitly. If one tests `=== "met"` alone, give it a table and a user exit.
- `NetInfo.configure` runs before `network.start()`. If it runs later, move it, or restart the runtime after it.
