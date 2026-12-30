---
description: "Reach in React Native and Expo: NetInfo or Expo Network as the source, Pulse as the activity source, and what a native source cannot tell."
---

# React Native and Expo

A React Native application reads the network through NetInfo, or through Expo Network on Expo SDK 57 and later. Both adapters take the module your application already has, and `Platform.OS`.

## NetInfo

```ts
import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { Platform } from "react-native";

export const network = new Reach({
  adapter: netInfo({ sdk: NetInfo, platform: Platform.OS }),
});

network.start();
```

NetInfo is borrowed: Reach never calls `configure`, and removes only its own listener. NetInfo keeps sending its own reachability requests whatever Reach reads; `internet: "ignore"` only leaves them out of Reach.

## Expo Network

```ts
import { Reach } from "@priemskiyyy/reach";
import { expoNetwork } from "@priemskiyyy/reach-expo-network";
import * as Network from "expo-network";
import { Platform } from "react-native";

export const network = new Reach({
  adapter: expoNetwork({ sdk: Network, platform: Platform.OS }),
});

network.start();
```

The mapping was read from `expo-network` 57 and 58. It reports no cost, expense or data preference, so a metering condition stays `unknown`; use NetInfo on Android if a feature needs metering.

## Pulse as the activity source

Automatic checks should run only while the app is in the foreground. [Pulse](https://priemskiyyy.github.io/pulse/) reads that from React Native's `AppState`, and its state goes in as it is:

```ts
import { Pulse } from "@priemskiyyy/pulse";
import { reactNative } from "@priemskiyyy/pulse/react-native";
import { Reach } from "@priemskiyyy/reach";
import { netInfo } from "@priemskiyyy/reach-netinfo";
import NetInfo from "@react-native-community/netinfo";
import { AppState, Platform } from "react-native";

const pulse = new Pulse({
  adapter: reactNative({ appState: AppState, platform: Platform.OS }),
});

pulse.start();

export const network = new Reach({
  adapter: netInfo({ sdk: NetInfo, platform: Platform.OS }),
  activity: pulse.state,
});

network.start();
```

A return to the foreground is a gap: older endpoint results end, the source is read again, and monitored endpoints with the `foreground` trigger check once. See [monitoring](monitoring.md). Start the Pulse first: until it runs its phase is `unknown`, which holds automatic checks, and the foreground that follows is a return.

On iOS, a system dialog, the control center and the app switcher make the app `inactive`. Pulse still calls that the foreground, so it pauses nothing and is no gap. Only `background` is.

Reach's foreground is eligibility for automatic checks, not a promise that the OS keeps your app running. Background work belongs to a background task library.

## On the web

Both native adapters are unavailable anywhere but iOS and Android. In a React Native for Web build they start with every fact `unsupported`, for the reason `source-unavailable`. Use the browser adapter for the web build if it matters.

Pulse's React Native adapter is unavailable there too, and then its phase stays `unknown` and no automatic check runs. Give the Pulse its own `browser()` adapter in a web build.

## Fetch and abort

Pass the check's `signal` to your client. Some React Native clients keep a request going after abort; Reach still times the check out at its deadline, but the request holds a slot until it settles. See [HTTP endpoints](http.md#abort-in-practice).

## What is verified

The adapters are tested against fakes modeled on each SDK's source, and the Expo example runs on the web against a fixture server. On 2026-10-02 it also ran by hand, as Release builds, on an Android emulator and an iOS simulator, over NetInfo. On 2026-12-28 it ran on [an iPhone and an Android phone](verification.md#run-on-two-phones). In these runs the activity came from a mapping of `AppState`. On 2026-12-29 it ran on the two phones [with a Pulse](verification.md#the-same-phones-with-a-pulse). Expo Network has not been run. The [verification matrix](verification.md#run-on-an-android-emulator-and-an-ios-simulator) says what was seen and lists what a device check has still to establish.
