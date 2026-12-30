# @priemskiyyy/reach-expo-network

The [Expo Network](https://docs.expo.dev/versions/latest/sdk/network/) source for [Reach](https://github.com/priemskiyyy/reach/tree/main/packages/core), on iOS and Android. Each platform reports different things through the same fields, so the mapping is per platform.

## Installation

```sh
pnpm add @priemskiyyy/reach @priemskiyyy/reach-expo-network
npx expo install expo-network
```

## Create a Reach

```ts
import { Reach } from "@priemskiyyy/reach";
import { expoNetwork } from "@priemskiyyy/reach-expo-network";
import * as Network from "expo-network";
import { Platform } from "react-native";

const network = new Reach({
  adapter: expoNetwork({ sdk: Network, platform: Platform.OS }),
});

network.start();
```

## Mapping

| Expo Network reports                     | Reach reads                                                      |
| ---------------------------------------- | ---------------------------------------------------------------- |
| `isConnected: true`                      | `connected`, with the type when Expo names one, on `native-path` |
| a live `NONE` event on iOS               | `disconnected`, type `none`, internet `offline` on `native-path` |
| a `NONE` read on iOS, initial or refresh | `unknown`, `source-ambiguous`                                    |
| `NONE` on Android, event or read         | `disconnected`, type `none`, internet `offline` on `native-path` |
| `UNKNOWN` with every flag false          | `unknown`, `source-ambiguous`                                    |
| `isInternetReachable: true` on Android   | internet `online` on `native-validation`                         |
| `isInternetReachable: false` on Android  | internet `unknown`, `source-ambiguous`                           |
| `isInternetReachable` on iOS             | nothing: iOS copies the path status into it                      |

Why the iOS read is not trusted: `expo-network` reads the path with a temporary monitor that gives up after five seconds, and answers a timeout with the same `NONE` tuple as no path. Its live events come from a real path, so a live `NONE` is.

Why Android's `UNKNOWN` is not trusted: Android answers `UNKNOWN` with every flag false after an exception it swallows, which says nothing about the network. On Expo SDK 57, a read on Android before 10 gives the same answer when there is no network. So an app that starts offline there stays `unknown` until an event says more. A network that goes away while the app runs is still `disconnected`.

Android's reachability is a validated network: internet capability, validation and a usable connection. A false one cannot tell which of those failed, so it is never offline.

No cost, expense or data preference is reported, and no transport set. A condition on `metered` stays `unknown`: use [NetInfo](https://github.com/priemskiyyy/reach/tree/main/packages/adapters/netinfo) on Android if you need metering.

## Options

| Option     | Default  | Meaning                                             |
| ---------- | -------- | --------------------------------------------------- |
| `sdk`      | required | `import * as Network from "expo-network"`.          |
| `platform` | required | `Platform.OS`. Only `ios` and `android` are mapped. |

## Behavior

- Anywhere but iOS and Android, the web included, the adapter is unavailable: the runtime starts with every fact `unsupported`, for the reason `source-unavailable`. Use [the browser adapter](https://github.com/priemskiyyy/reach/tree/main/packages/adapters/browser) on the web.
- The adapter subscribes before its first read, so a change that arrives during that read wins over it.
- It never calls the IP address or airplane mode helpers.
- Releasing removes only the adapter's own subscription.
- `refresh()` reads `getNetworkStateAsync()` again, which on iOS cannot confirm no path.
- `native` is the module you passed.

## Tests

The mapping was read from the iOS and Android sources of `expo-network` 58.0.1, and compared with those of 57.0.3 and 58.0.6. The tests run against an in-process fake modeled on them, through the shared adapter conformance suite on both platforms, and a type contract proves that the real modules and states of Expo SDK 57 and 58 fit.

On 2026-12-30 the adapter ran on Expo SDK 57, [on an iOS simulator, an Android emulator, an iPhone and a Galaxy](https://github.com/priemskiyyy/reach/blob/main/docs/verification.md#expo-network-on-a-simulator-an-emulator-and-two-phones). It has not been run on Expo SDK 58, and nobody has seen it notice a network that changes on an iPhone.

On iOS, before 57.0.3 and 58.0.4, the module hears no change any more once its last listener has gone, so a second session of Reach stays with what it read. Update `expo-network`, or hold one lease for as long as the application lives.

## License

MIT
