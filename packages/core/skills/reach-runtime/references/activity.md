# Activity sources

`activity` is an observable of the app's lifecycle phase: `foreground`, `background` or `unknown`. Reach reads it while the runtime runs. The value at adoption is the baseline, and only a later change to `foreground` is a return.

With an activity source:

- Automatic endpoint checks run only while it reads `foreground`; `background` and `unknown` both hold them. `check()` called by hand always runs.
- A return to the foreground is a gap: the generation advances, every older endpoint result ends, the source is read again, and endpoints monitored with the `foreground` trigger check once, and once more when that read finds another network.
- A monitoring `interval` is allowed. Without an activity source, an `interval` throws `INVALID_CONFIGURATION` at construction unless the policy sets `allowWithoutActivity`. The `foreground` trigger then always throws.

Until the read after a return answers, facts stay `current` with the values they had before the suspension. Await `network.refresh()` before a decision that cannot tolerate a stale yes.

## On the web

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

Reach reads `activity` once the runtime runs, which on a server includes a runtime over the unavailable browser source. There a `get` that throws counts as `unknown` and a `subscribe` that throws is reported as a listener error, so start the Reach on the client only.

## In React Native

```ts
import type { Activity, ObservableValue } from "@priemskiyyy/reach";
import { AppState } from "react-native";
import type { AppStateStatus } from "react-native";

const ACTIVITIES = {
  active: "foreground",
  background: "background",
  inactive: "background",
  extension: "background",
  unknown: "unknown",
} satisfies Record<AppStateStatus, Activity>;

// React Native types the current state as a plain string from 0.87, and a later release can add a status.
const isStatus = (state: string): state is AppStateStatus =>
  Object.prototype.hasOwnProperty.call(ACTIVITIES, state);

const readActivity = (state: string | null | undefined): Activity => {
  if (state === null || state === undefined || !isStatus(state)) {
    return "unknown";
  }

  return ACTIVITIES[state];
};

export const appActivity = {
  get: () => readActivity(AppState.currentState),
  subscribe: (listener) => {
    const subscription = AppState.addEventListener("change", listener);

    return () => {
      subscription.remove();
    };
  },
} satisfies ObservableValue<Activity>;
```

Pass `activity: appActivity` to the Reach beside `netInfo()` or `expoNetwork()`. Reach's foreground is eligibility for automatic checks, not a promise that the OS keeps the app running; background work belongs to a background task library.

## Mistakes

- **Reporting user idleness as background.** Whether the user is interacting says nothing about the network. Report the app's lifecycle phase only, and keep `unknown` when the platform cannot say.
- **An `interval` without activity.** It fails at construction. Pass an activity source, or set `allowWithoutActivity: true` when polling in the background is acceptable.
- **A `subscribe` that never removes its listener.** Reach calls the returned function when the runtime stops; it must remove exactly the listener it added.
