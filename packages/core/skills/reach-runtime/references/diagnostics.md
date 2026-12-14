# Diagnostics

`network.diagnostics` is an observable snapshot of who holds what in the runtime, with an event stream beside it. Reading or subscribing to either acquires no lease, starts no monitor and checks nothing.

## The snapshot

```ts
import { network } from "src/network";

const render = () => {
  const { runtime, leases, checks, endpoints } = network.diagnostics.get();

  console.info(runtime, leases, checks.outstanding, checks.detached);

  for (const { name, monitors, waiters, status, checking } of endpoints) {
    console.info(name, monitors, waiters, status, checking);
  }
};

render();

const stop = network.diagnostics.subscribe(render);
```

| Field               | Holds                                                                                             |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| `runtime`           | `idle`, `starting`, `running`, `error` or `disposed`                                              |
| `adapter`           | the adapter's name                                                                                |
| `session`           | the current source session's number, or `null`                                                    |
| `networkGeneration` | the state's generation                                                                            |
| `capabilities`      | what the session declared, or `null`                                                              |
| `leases`            | how many runtime leases are held                                                                  |
| `checks`            | `outstanding` checks still running, and how many of them are `detached`                           |
| `endpoints`         | per endpoint: `name`, `monitors`, `waiters`, `status` and `checking`                              |
| `counters`          | duplicate and discarded observations, late callbacks, skipped checks, listener and cleanup errors |

A detached check is one Reach stopped waiting for, at its deadline or on a network change, whose own promise has not settled. It still holds one of `maxOutstandingChecks`. A growing `detached` count means a client that ignores the check's `signal`.

## Events

```ts
import type { ReachDiagnosticEventType } from "@priemskiyyy/reach";
import { network } from "src/network";

const WORTH_REPORTING = {
  "lease-acquired": false,
  "lease-released": false,
  "session-opening": false,
  "session-opened": false,
  "source-unavailable": false,
  "session-failed": true,
  "session-stopped": false,
  disposed: false,
  "observation-accepted": false,
  "observation-duplicate": false,
  "observation-discarded": false,
  "late-callback": false,
  "source-invalidated": true,
  "source-error": true,
  "refresh-started": false,
  "refresh-settled": false,
  "monitor-acquired": false,
  "monitor-released": false,
  "check-started": false,
  "check-joined": false,
  "check-completed": false,
  "check-aborted": false,
  "check-superseded": true,
  "check-failed": true,
  "check-skipped": false,
  // Reach rethrows these where your error reporter already sees them.
  "listener-error": false,
  "cleanup-error": false,
} satisfies Record<ReachDiagnosticEventType, boolean>;

export const stopReporting = network.diagnostics.events.subscribe(
  ({ type, endpoint, reason, networkGeneration }) => {
    if (!WORTH_REPORTING[type]) {
      return;
    }

    console.info("network", { type, endpoint, reason, networkGeneration });
  },
);
```

The table names every event type, so a type added in a later version fails to compile until you decide whether it is worth reporting.

Unlike the other observables, the event listener receives the event. Events are recorded only while someone subscribes, so an application that never listens pays nothing, and there is no history to read later.

Each event carries `type` and `timestamp`. It names its `session` and `networkGeneration`. Where they apply, it also carries `endpoint`, `check` and `reason`.

| About        | Event types                                                                                                              |
| ------------ | ------------------------------------------------------------------------------------------------------------------------ |
| leases       | `lease-acquired`, `lease-released`                                                                                       |
| sessions     | `session-opening`, `session-opened`, `session-failed`, `session-stopped`, `source-unavailable`                           |
| observations | `observation-accepted`, `observation-duplicate`, `observation-discarded`, `late-callback`                                |
| the source   | `source-invalidated`, `source-error`                                                                                     |
| refreshes    | `refresh-started`, `refresh-settled`                                                                                     |
| monitors     | `monitor-acquired`, `monitor-released`                                                                                   |
| checks       | `check-started`, `check-joined`, `check-completed`, `check-aborted`, `check-superseded`, `check-failed`, `check-skipped` |
| your code    | `listener-error`, `cleanup-error`                                                                                        |
| the end      | `disposed`                                                                                                               |

No event or snapshot carries a scope key, an account, a URL, a request or a response; an endpoint is named by the name you gave it. Diagnostics can go to an error reporter as they are.

## Mistakes

- **Treating diagnostics as demand.** A status panel that subscribes to diagnostics or endpoint state starts nothing; nothing checks until `check()` or `monitor()` asks.
- **Polling `diagnostics.get()` on a timer.** Subscribe; the snapshot keeps its identity while nothing changed.
- **Expecting earlier events.** Subscribe before the moment you need to see; events from before the subscription were never recorded.
