---
name: netinfo-adapter
description: 'Use when observing the network in React Native or Expo through
  NetInfo with @priemskiyyy/reach-netinfo: netInfo({ sdk, platform, internet
  }), passing Platform.OS and the NetInfo module, how isConnected, type and
  isInternetReachable map to facts, why a false reachability is unknown and
  not offline, Android-only metering, internet: "ignore", NetInfo.configure
  and refresh, the web build, and replacing useNetInfo or addEventListener
  with Reach conditions. Not for Expo Network (expo-network-adapter) or the
  activity source (reach-runtime).'
metadata:
  purpose: "Teach the conservative NetInfo mapping, so React Native code stops treating isInternetReachable false as offline, stops reading NetInfo beside Reach, and decides on unknown for the facts NetInfo cannot report."
  type: core
  library: "@priemskiyyy/reach-netinfo"
  library_version: "0.1.0"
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

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first, and pass an activity source from reach-runtime's activity reference (the `AppState` version) so endpoint checks follow the app's foreground. `netInfo()` maps NetInfo's reports onto Reach's facts conservatively: an ambiguous answer stays `unknown` instead of becoming offline.

## Setup

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";

export const network = new Reach({
  adapter: netInfo({ sdk: NetInfo, platform: Platform.OS }),
});

network.start();
```

| Option     | Default    | Means                                                                               |
| ---------- | ---------- | ----------------------------------------------------------------------------------- |
| `sdk`      | required   | NetInfo's default export; the adapter never imports it                              |
| `platform` | required   | `Platform.OS`; only `ios` and `android` are mapped                                  |
| `internet` | `reported` | `ignore` leaves NetInfo's reachability out: `internet.status` becomes `unsupported` |

Anywhere but iOS and Android, the web included, the adapter is unavailable and the runtime runs with every fact `unsupported` for the reason `source-unavailable`. The adapter borrows the module you pass and never calls `configure`: NetInfo's configuration is global and yours.

## Core Patterns

### Know what NetInfo's answers become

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

`connection.transports`, `cost.expensive`, `preferences.constrained` and `preferences.saveData` are always unsupported, so a condition requiring them stays `unknown` on every NetInfo device.

### Decide from conditions, not from NetInfo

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

A condition carries the reason with it (`unsupported` on iOS, `mismatch` on a metered Android link), so the same code is right on both platforms. In components, read it with `useCondition` from `@priemskiyyy/reach-react`.

### Refresh and configuration

`network.refresh()` calls `NetInfo.refresh()` and reports what it read. NetInfo keeps sending its own reachability requests whatever Reach reads; configure them with `NetInfo.configure` before the Reach starts. If you reconfigure NetInfo later in a way that drops its listeners, restart the runtime afterwards: release every lease, then start again.

### The web build of a React Native app

NetInfo's web module reads the browser under other names, and the adapter is unavailable there by design. Choose the adapter by platform when the app also runs on the web:

```ts
import { Reach } from "@priemskiyyy/reach";
import type { NetworkAdapter } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";

const adapter: NetworkAdapter<unknown> =
  Platform.OS === "web"
    ? browser()
    : netInfo({ sdk: NetInfo, platform: Platform.OS });

export const network = new Reach({ adapter });
```

### The native object

`network.native.get()` is the NetInfo module you passed. Releasing a session removes only the adapter's own listener; other NetInfo listeners in your app stay.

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

export const useIsOffline = () =>
  useCondition(noPath, ({ status }) => status === "met");
```

NetInfo reports `isInternetReachable: false` after its own reachability request failed or was skipped, while the device has a working path. Reach reads that as `unknown` with `source-ambiguous`; only a native report of no path is offline. Source: src/utils/readNetInfoInternet.ts.

### HIGH: Reading NetInfo beside Reach

`useNetInfo()`, `NetInfo.fetch()` or `NetInfo.addEventListener` next to a Reach gives the app two models of the network that disagree on every ambiguous answer. Read facts and conditions from the Reach, and endpoints for whether your service answers. Source: docs/adapters.md#what-the-table-means-for-you.

### HIGH: Expecting metering on iOS

`{ metered: false }` is `unknown` with `unsupported` on iOS through NetInfo, always. A feature gated on `met` never runs on iPhones. Decide `unknown` per feature and give the user an exit such as "allow any network". Source: src/utils/getNetInfoCapabilities.ts.

### HIGH: Omitting the activity source

Without `activity`, Reach treats the app as always in the foreground: a network change in the background still triggers monitored checks, a return to the foreground is not a gap, and an `interval` or the `foreground` trigger throws `INVALID_CONFIGURATION` at construction. Pass the `AppState` activity source from reach-runtime's activity reference. Source: docs/react-native.md#appstate-as-the-activity-source.

### MEDIUM: Expecting `internet: "ignore"` to stop NetInfo's requests

It changes what Reach reads, not what NetInfo does. Turn NetInfo's reachability requests off with `NetInfo.configure`. Source: packages/adapters/netinfo/README.md#options.

### MEDIUM: Requiring low data mode

`{ constrained: false }` can never be met through NetInfo: the fact is unsupported. Leave it out or decide `unknown`. Source: src/utils/readNetInfoObservation.ts.

## Completion

- The Reach uses `netInfo({ sdk: NetInfo, platform: Platform.OS })` with an `AppState` activity source, and the browser adapter on a web build.
- No code reads `useNetInfo`, `NetInfo.fetch` or `isInternetReachable` beside the Reach.
- Features that depend on metering or low data mode map `unknown` explicitly.
- NetInfo is configured before the Reach starts.
