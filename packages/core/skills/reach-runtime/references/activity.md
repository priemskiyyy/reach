# Activity sources

`activity` is an observable of `{ phase }`, the app's lifecycle phase: `foreground`, `background` or `unknown`. Pass the state of a Pulse from `@priemskiyyy/pulse`: `activity: pulse.state`. Reach reads it while the runtime runs, and only the `phase`. The value at adoption is the baseline, and only a later change to `foreground` is a return.

With an activity source:

- Automatic endpoint checks run only while it reads `foreground`; `background` and `unknown` both hold them. `check()` called by hand always runs.
- A return to the foreground is a gap: the generation advances, every older endpoint result ends, the source is read again, and endpoints monitored with the `foreground` trigger check once, and once more when that read finds another network.
- A monitoring `interval` is allowed. Without an activity source, an `interval` throws `INVALID_CONFIGURATION` at construction unless the policy sets `allowWithoutActivity`. The `foreground` trigger then always throws.

Until the read after a return answers, facts stay `current` with the values they had before the suspension. Await `network.refresh()` before a decision that cannot tolerate a stale yes.

## On the web

```ts
import { Pulse } from "@priemskiyyy/pulse";
import { browser as page } from "@priemskiyyy/pulse/browser";
import { Reach } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";

const pulse = new Pulse({ adapter: page() });

pulse.start();

export const network = new Reach({
  adapter: browser(),
  activity: pulse.state,
});
```

On a server the Pulse finds no page, and its phase stays `unknown`.

## In React Native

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

Pass `activity: pulse.state` to the Reach beside `netInfo()` or `expoNetwork()`. In a React Native for Web build the Pulse needs its `browser()` adapter: the React Native one is unavailable there, and automatic checks would wait for ever. On iOS, a system dialog or the control center makes the app `inactive`, which is still the `foreground` of a Pulse: it pauses nothing and is no return. Reach's foreground is eligibility for automatic checks, not a promise that the OS keeps the app running; background work belongs to a background task library.

## A source of your own

Any `{ get, subscribe }` whose `get` answers an object with a `phase` fits, such as a fake in a test. Reach compares the phase, so `get` may answer a new object each time. A `get` that throws counts as `unknown`, and a `subscribe` that throws is reported as a listener error.

## Mistakes

- **Starting the Pulse late, or never.** Until `pulse.start()` the phase is `unknown`, which holds every automatic check. Start it before the Reach, because the first `foreground` after that is a return.
- **Passing the Pulse, or its phase.** `activity` takes `pulse.state`. A source of a bare `"foreground"` text, as in Reach 0.1, does not compile.
- **Reporting user idleness as background.** Whether the user is interacting says nothing about the network. Report the app's lifecycle phase only, and keep `unknown` when the platform cannot say.
- **An `interval` without activity.** It fails at construction. Pass an activity source, or set `allowWithoutActivity: true` when polling in the background is acceptable.
- **A `subscribe` that never removes its listener.** Reach calls the returned function when the runtime stops; it must remove exactly the listener it added.
