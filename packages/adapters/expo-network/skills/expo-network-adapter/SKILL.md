---
name: expo-network-adapter
description: "Use when observing the network in an Expo app through
  expo-network with @priemskiyyy/reach-expo-network: expoNetwork({ sdk,
  platform }) with import * as Network and Platform.OS, the per-platform
  mapping of isConnected, type and isInternetReachable, why an iOS NONE read
  and Android UNKNOWN are unknown, Android's validated internet, no cost
  facts, Expo SDK 58 and expo-network 58.0.1 as the floor, refresh, the web
  build, and replacing useNetworkState with Reach conditions. Not for NetInfo
  (netinfo-adapter) or the activity source (reach-runtime)."
metadata:
  purpose: "Teach the per-platform Expo Network mapping, so Expo code stops treating its false answers as offline, stops requiring cost facts it never reports, and picks NetInfo where a feature needs metering or the SDK is older than 58."
  type: core
  library: "@priemskiyyy/reach-expo-network"
  library_version: "0.1.0"
sources:
  - src/expoNetwork.ts
  - src/utils/readExpoInternet.ts
  - src/utils/readExpoStatus.ts
  - src/utils/trustsNoPath.ts
  - src/utils/getExpoCapabilities.ts
  - priemskiyyy/reach:docs/adapters.md
  - priemskiyyy/reach:docs/react-native.md
  - priemskiyyy/reach:packages/adapters/expo-network/README.md
requires:
  - "@priemskiyyy/reach#reach-runtime"
  - "@priemskiyyy/reach#network-conditions"
---

# The Expo Network adapter

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first, and pass the `AppState` activity source from reach-runtime's activity reference. `expoNetwork()` maps `expo-network`'s reports per platform, because iOS and Android report different things through the same fields. It needs `expo-network` 58.0.1 or later (Expo SDK 58); on Expo SDK 57, use `@priemskiyyy/reach-netinfo`.

## Setup

```ts
// src/network.ts
import { Reach } from "@priemskiyyy/reach";
import { expoNetwork } from "@priemskiyyy/reach-expo-network";
import { http } from "@priemskiyyy/reach-http";
import * as Network from "expo-network";
import { Platform } from "react-native";
import { client } from "src/client";

export const network = new Reach({
  adapter: expoNetwork({ sdk: Network, platform: Platform.OS }),
  endpoints: {
    api: http({
      request: ({ signal }) => client.health.get({ signal }),
      test: ({ status }) => status === "ready",
      staleAfter: 30_000,
    }),
  },
});

network.start();
```

`sdk` is the module namespace and `platform` is `Platform.OS`; only `ios` and `android` are mapped. Anywhere else, the web included, the adapter is unavailable and the runtime runs with every fact `unsupported` for the reason `source-unavailable`; use `browser()` from `@priemskiyyy/reach-browser` for a web build. The adapter never calls the IP address or airplane mode helpers.

The mapping was read from the sources of `expo-network` 58.0.1 and is tested against a fake modeled on them; the adapter has not been run on a device, emulator or simulator. Check the behavior your feature depends on, on your own devices, before relying on it.

## Core Patterns

### Know what each platform reports

| Expo Network reports                     | Reach reads                                                      |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `isConnected: true`                      | `connected`, with the type when Expo names one, on `native-path` |
| a live `NONE` event on iOS               | `disconnected`, type `none`, internet `offline` on `native-path` |
| a `NONE` read on iOS, initial or refresh | `unknown`, `source-ambiguous`                                    |
| `NONE` on Android, event or read         | `disconnected`, type `none`, internet `offline` on `native-path` |
| `UNKNOWN` with every flag false          | `unknown`, `source-ambiguous`                                    |
| `isInternetReachable: true` on Android   | internet `online` on `native-validation`                         |
| `isInternetReachable: false` on Android  | internet `unknown`, `source-ambiguous`                           |
| `isInternetReachable` on iOS             | not read: iOS copies the path status into it                     |

On iOS, `internet.status` is only ever `offline` (on a live `NONE`) or `unknown`. The iOS read gives up after five seconds and answers a timeout with the same `NONE` as no path, so only live events are trusted. Android answers `UNKNOWN` after an exception it swallowed, which says nothing about the network. `cost.metered`, `cost.expensive`, `preferences.constrained`, `preferences.saveData` and `connection.transports` are always unsupported.

### Decide on the platform's own evidence

```ts
import { all } from "@priemskiyyy/reach";
import type { ConditionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

type Upload = "upload" | "wait" | "pause";

const canUpload = all(
  network.endpoint("api").available,
  network.condition({ connection: "connected" }),
);

const UPLOAD = {
  met: "upload",
  unknown: "wait",
  unmet: "pause",
} satisfies Record<ConditionStatus, Upload>;

export const uploadDecision = () => UPLOAD[canUpload.get().status];
```

Use `{ internet: "online" }` only where Android's validated answer is what the feature needs; on iOS it is never met. Your endpoint is the evidence that your service answers on both.

### Refresh

`network.refresh()` reads `getNetworkStateAsync()` again. On iOS that read cannot confirm no path: a `NONE` from it stays `unknown`. A live event is what turns a disconnection into a fact.

## Common Mistakes

### HIGH: Reading `useNetworkState` beside Reach

Wrong:

```ts
import { useNetworkState } from "expo-network";

export const useIsOffline = () => {
  const { isInternetReachable } = useNetworkState();

  return isInternetReachable === false;
};
```

Correct:

```ts
import { useCondition } from "@priemskiyyy/reach-react";
import { network } from "src/network";

const disconnected = network.condition({ connection: "disconnected" });

export const useIsOffline = () =>
  useCondition(disconnected, ({ status }) => status === "met");
```

`isInternetReachable` is false on Android when validation fails or the network is suspended, and on iOS a timed-out read looks like no path. Reading the SDK directly gives the app a second model that calls those offline. Source: src/utils/readExpoInternet.ts.

### HIGH: Gating a feature on metering

`{ metered: false }` is `unknown` with `unsupported` on every Expo Network device. Decide `unknown` explicitly with a user exit, or use `netInfo()` on Android, which reports metering. Source: src/utils/getExpoCapabilities.ts.

### HIGH: Requiring the internet on iOS

`{ internet: "online" }` is never met on iOS through Expo Network. Check your endpoint instead. Source: src/utils/readExpoInternet.ts.

### HIGH: Installing it on Expo SDK 57

The peer is `expo-network` 58.0.1 or later, and the mapping was read from 58's sources. On SDK 57 use `@priemskiyyy/reach-netinfo`. Source: packages/adapters/expo-network/package.json.

### MEDIUM: Expecting a refresh to confirm a disconnection on iOS

A refresh is a read, and an iOS `NONE` read is ambiguous. Wait for the live event, or show `unknown` until it arrives. Source: src/utils/trustsNoPath.ts.

## Completion

- The project is on Expo SDK 58 with `expo-network` 58.0.1 or later, and the Reach uses `expoNetwork({ sdk: Network, platform: Platform.OS })` with an `AppState` activity source.
- No code reads `useNetworkState`, `getNetworkStateAsync` or `isInternetReachable` beside the Reach.
- No feature requires `metered`, `expensive`, `constrained` or, on iOS, `internet` without an explicit `unknown` choice.
- The behavior the app depends on was checked on a real device.
