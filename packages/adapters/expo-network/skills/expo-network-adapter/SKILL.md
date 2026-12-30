---
name: expo-network-adapter
description: "Use when observing the network in an Expo app through
  expo-network with @priemskiyyy/reach-expo-network: setting it up, what iOS
  and Android each report, why a failed or timed-out read is not offline,
  the cost facts it never reports, the Expo SDK version it needs, refreshing,
  a web build, and replacing useNetworkState. Not for NetInfo
  (netinfo-adapter) or the activity source (reach-runtime)."
metadata:
  purpose: "Teach the per-platform Expo Network mapping, so Expo code stops treating its false answers as offline, stops requiring cost facts it never reports, and picks NetInfo where a feature needs metering or the SDK is older than 57."
  type: core
  library: "@priemskiyyy/reach-expo-network"
  library_version: "0.2.0"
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

Read `@priemskiyyy/reach#reach-runtime` and `@priemskiyyy/reach#network-conditions` first. `expoNetwork()` maps `expo-network`'s reports per platform, because iOS and Android report different things through the same fields. It needs `expo-network` 57 or later, which is Expo SDK 57. On an older SDK, use `@priemskiyyy/reach-netinfo`.

## Rules

- Pass the `expo-network` namespace, `Platform.OS` and the state of a Pulse as the activity source (see Setup).
- Decide from conditions and your endpoint, never from `useNetworkState` beside the Reach (see Decide on the platform's own evidence).
- Never gate a feature on cost facts; on Android, use `netInfo()` when a feature needs metering (see What each platform reports).
- Require `{ internet: "online" }` only for Android's validated answer, and check your endpoint on iOS (see Decide on the platform's own evidence).
- Check the behavior a feature depends on, on a real device (see Setup).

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
import { expoNetwork } from "@priemskiyyy/reach-expo-network";
import { http } from "@priemskiyyy/reach-http";
import * as Network from "expo-network";
import { Platform } from "react-native";
import { client } from "src/client";
import { pulse } from "src/pulse";

export const network = new Reach({
  adapter: expoNetwork({ sdk: Network, platform: Platform.OS }),
  activity: pulse.state,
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

- `sdk` is the module namespace, and `platform` is `Platform.OS`. The Pulse, from the package `@priemskiyyy/pulse`, reads React Native's `AppState`; see reach-runtime's activity reference.
- Only `ios` and `android` are mapped. Anywhere else, the web included, the adapter is unavailable and the runtime runs with every fact `unsupported` for the reason `source-unavailable`. Use `browser()` from `@priemskiyyy/reach-browser` for a web build. The Pulse has a `browser()` of its own, as above: `reactNative()` alone stays `unknown` on the web without an error, and no automatic check runs.
- The adapter never calls the IP address or airplane mode helpers.
- The mapping was read from the sources of `expo-network` 57 and 58 and is tested against a fake modeled on them. The adapter has run on a simulator and an emulator with Expo SDK 57, and on no phone, so check the behavior your feature depends on, on your own devices, before relying on it.
- On iOS, `expo-network` before 57.0.3 and 58.0.4 hears no change once its last listener has gone. Use a later one, or hold one lease for as long as the app lives.

## What each platform reports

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

- On iOS, `internet.status` is only ever offline, on a live `NONE`, or unknown.
- The iOS read gives up after five seconds and answers a timeout with the same `NONE` as no path, so only live events are trusted.
- Android answers `UNKNOWN` after an exception it swallowed, which says nothing about the network. On Expo SDK 57, a read on Android before 10 also answers it when there is no network, so an app that starts offline there stays `unknown`. A network lost while the app runs is still `disconnected`.

These facts are always unsupported:

- `cost.metered` and `cost.expensive`;
- `preferences.constrained` and `preferences.saveData`;
- `connection.transports`.

## Core Patterns

### Decide on the platform's own evidence

Use this when a feature needs a link or your service on both platforms.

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

- Use `{ internet: "online" }` only where Android's validated answer is what the feature needs. On iOS it is never met.
- Your endpoint is the evidence that your service answers on both platforms.

### Refresh without expecting a disconnection

Use this when a decision needs a fresh read.

```ts
import { network } from "src/network";

export const confirmConnection = async () => {
  const { state } = await network.refresh();

  return state.connection.status;
};
```

- `network.refresh()` reads `getNetworkStateAsync()` again.
- On iOS that read cannot confirm no path: a `NONE` from it stays `unknown`.
- A live event is what turns a disconnection into a fact.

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

// Unknown is not offline, so only a known disconnection counts.
export const useIsOffline = () =>
  useCondition(disconnected, ({ status }) => status === "met");
```

`isInternetReachable` is false on Android when validation fails or the network is suspended, and on iOS a timed-out read looks like no path. Reading the SDK directly gives the app a second model that calls those offline. Source: src/utils/readExpoInternet.ts.

### HIGH: Gating a feature on metering

Wrong:

```ts
import { network } from "src/network";

const unmetered = network.condition({ metered: false });

export const shouldPrefetch = () => unmetered.get().status === "met";
```

Correct:

```ts
import type { ConditionStatus } from "@priemskiyyy/reach";
import { network } from "src/network";

type Prefetch = "prefetch" | "ask" | "skip";

const unmetered = network.condition({ metered: false });

// Expo Network never reports metering, so unknown asks the user.
const PREFETCH = {
  met: "prefetch",
  unknown: "ask",
  unmet: "skip",
} satisfies Record<ConditionStatus, Prefetch>;

export const prefetchDecision = () => PREFETCH[unmetered.get().status];
```

`{ metered: false }` is `unknown` with `unsupported` on every Expo Network device. Decide `unknown` explicitly with a user exit, or use `netInfo()` on Android, which reports metering. Source: src/utils/getExpoCapabilities.ts.

### HIGH: Requiring the internet on iOS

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

`{ internet: "online" }` is never met on iOS through Expo Network. Check your endpoint instead. Source: src/utils/readExpoInternet.ts.

### HIGH: Installing it on an Expo SDK older than 57

Wrong, on Expo SDK 56:

```sh
npx expo install @priemskiyyy/reach @priemskiyyy/reach-expo-network expo-network
```

Correct, on Expo SDK 56:

```sh
npx expo install @priemskiyyy/reach @priemskiyyy/reach-netinfo @react-native-community/netinfo
```

The peer is `expo-network` 57 or later, and the mapping was read from the sources of 57 and 58. On an older SDK, use `@priemskiyyy/reach-netinfo`. Source: packages/adapters/expo-network/package.json.

### MEDIUM: Expecting a refresh to confirm a disconnection on iOS

A refresh is a read, and an iOS `NONE` read is ambiguous. Wait for the live event, or show `unknown` until it arrives. Source: src/utils/trustsNoPath.ts.

## Completion

- Read `package.json`. The project is on Expo SDK 57 or later, with the `expo-network` of that SDK. If it is on an older one, switch to `@priemskiyyy/reach-netinfo`.
- Read `src/network.ts`. The Reach uses `expoNetwork({ sdk: Network, platform: Platform.OS })` with `activity: pulse.state`. If the activity source is missing, add it from reach-runtime's activity reference.
- Search for `useNetworkState`, `getNetworkStateAsync` and `isInternetReachable`. None is read beside the Reach. If one is, replace it with a condition.
- No feature requires metered, expensive, constrained or, on iOS, internet without an explicit `unknown` choice. If one does, map `unknown` or check the endpoint.
- Run the feature on a real iPhone and a real Android phone, online and offline. If it behaves differently from this skill, trust the device and report the difference.
