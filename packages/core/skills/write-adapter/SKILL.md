---
name: write-adapter
description: "Use when writing a Reach network adapter for a source the shipped
  adapters do not cover (@priemskiyyy/reach): the NetworkAdapter shape with
  name, available and open(context), emit, reserve for slower reads,
  invalidate for gaps, reportError, onDispose cleanups, the session's native
  object, capabilities and refresh, complete NetworkObservation reports,
  FieldObservation statuses and bases, typing a provider structurally instead
  of importing it, and proving the adapter with testNetworkAdapter from
  @priemskiyyy/reach/testing. Not for using the browser, NetInfo or Expo
  Network adapters, or the mock network in application tests (test-network)."
metadata:
  purpose: "Teach adapters that are cold until opened, subscribe before they read, report every fact on every emit, never claim more than the source said, keep slow reads ordered, and prove all of it with the conformance suite."
  type: core
  library: "@priemskiyyy/reach"
  library_version: "0.1.0"
sources:
  - src/types/NetworkAdapter.ts
  - src/types/NetworkAdapterContext.ts
  - src/types/NetworkSession.ts
  - src/types/NetworkObservation.ts
  - src/types/FieldObservation.ts
  - src/types/FieldCapability.ts
  - src/testing/testNetworkAdapter.ts
  - priemskiyyy/reach:docs/writing-an-adapter.md
requires:
  - reach-runtime
---

# Writing a network adapter

Read reach-runtime first. An adapter maps one source's reports onto Reach's facts, and nothing more: it decides nothing, retries nothing and keeps no history. The runtime owns the session, the ordering, the timeouts and the cleanup; the adapter reads, reports and removes its own listeners.

## Setup

```ts
// src/link.ts
import type {
  FieldObservation,
  NetworkAdapter,
  NetworkCapabilities,
  NetworkObservation,
} from "@priemskiyyy/reach";

export type LinkState = { up: boolean; wifi: boolean };

export type LinkSource = {
  read: () => Promise<LinkState>;
  subscribe: (listener: (state: LinkState) => void) => () => void;
};

const unsupported = { status: "unsupported" } satisfies FieldObservation<never>;

const CAPABILITIES = {
  "connection.status": {
    support: "supported",
    notifications: "complete",
    bases: ["provider-report"],
  },
  "connection.type": {
    support: "supported",
    notifications: "complete",
    bases: ["provider-report"],
  },
  "connection.transports": { support: "unsupported" },
  "internet.status": { support: "unsupported" },
  "cost.metered": { support: "unsupported" },
  "cost.expensive": { support: "unsupported" },
  "preferences.constrained": { support: "unsupported" },
  "preferences.saveData": { support: "unsupported" },
} satisfies NetworkCapabilities;

const readType = ({ up, wifi }: LinkState) => {
  if (!up) {
    return "none";
  }

  return wifi ? "wifi" : "other";
};

const toObservation = (state: LinkState): NetworkObservation => ({
  connection: {
    status: {
      status: "current",
      value: state.up ? "connected" : "disconnected",
      basis: "provider-report",
    },
    type: {
      status: "current",
      value: readType(state),
      basis: "provider-report",
    },
    transports: unsupported,
  },
  internet: { status: unsupported },
  cost: { metered: unsupported, expensive: unsupported },
  preferences: { constrained: unsupported, saveData: unsupported },
});

export const link = (source: LinkSource): NetworkAdapter<LinkSource> => ({
  name: "link",
  available: () => true,
  open: (context) => {
    context.onDispose(
      source.subscribe((state) => context.emit(toObservation(state))),
    );

    const firstRead = context.reserve();

    source
      .read()
      .then(
        (state) => firstRead.emit(toObservation(state)),
        firstRead.reportError,
      );

    return {
      native: source,
      capabilities: CAPABILITIES,
      refresh: async ({ emit }) => {
        emit(toObservation(await source.read()));
      },
    };
  },
});
```

Pass it like any other adapter: `new Reach({ adapter: link(source) })`. The adapter takes the provider as an argument and types it structurally, so it never imports or configures the SDK.

## Core Patterns

### The shape

| Part                   | Does                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `name`                 | appears in diagnostics and error messages                                                                                  |
| `available()`          | a cheap, synchronous probe of the host; `false` runs the Reach with every fact `unsupported` (reason `source-unavailable`) |
| `open(context)`        | starts a session: subscribes, reads, and returns the session or a promise of it                                            |
| session `native`       | what `network.native` exposes, usually the provider you were given                                                         |
| session `capabilities` | one entry per fact: `{ support: "unsupported" }` or `{ support: "supported", notifications, bases }`                       |
| session `refresh?`     | `({ signal, emit })`: read again and report; without it `network.refresh()` answers `unsupported`                          |

Opening is the only moment the adapter touches the source. A throwing `open` or a rejected promise fails the opening with `SOURCE_ERROR`; one slower than `timeouts.open` fails with `SOURCE_TIMEOUT`.

### The context

| Member               | Use                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `emit(observation)`  | report one complete observation now                                                                                       |
| `reserve()`          | take a place in the order now for a read that answers later; the slot has `emit` and `reportError`                        |
| `invalidate()`       | the source may have missed changes: every current fact goes stale and the generation advances                             |
| `reportError(error)` | the source broke: every fact it supports becomes `error` until the next report and the generation advances; never offline |
| `onDispose(cleanup)` | register a cleanup; the runtime runs every one when the session ends, even when one throws                                |

A report that arrives after its session ended is ignored and counted as a late callback. A reserved slot's report loses to anything emitted after the slot was taken, so an event that arrived during a slow read wins over the read.

### Report every fact on every emit

Every `NetworkObservation` names all eight facts, and the type enforces it. Each one is a `FieldObservation`:

| Status        | Shape                                 | Use                                                            |
| ------------- | ------------------------------------- | -------------------------------------------------------------- |
| `current`     | `{ status: "current", value, basis }` | the source said it, on this basis                              |
| `unknown`     | `{ status: "unknown", reason? }`      | the source could not tell now; reason defaults to `unobserved` |
| `unsupported` | `{ status: "unsupported" }`           | the source can never observe it; declared unsupported too      |
| `error`       | `{ status: "error", reason? }`        | reading this fact failed; reason defaults to `source-error`    |

Nothing keeps an earlier value: a fact you report `unknown` is unknown, even if a moment ago it was current. When the source is ambiguous, report `{ status: "unknown", reason: "source-ambiguous" }`, never a guess.

The basis says what kind of evidence it is: `provider-report` for a provider's own answer, `native-path` and `native-validation` for an OS path and its validation, `native-metering` and `native-expense` for OS cost flags, `browser-hint` for browser hints, `user-data-preference` for the user's settings, `custom` otherwise. Each basis you report must appear in that fact's `bases`. Core does not enforce this at runtime; the conformance suite does.

### Prove it with the conformance suite

```ts
// src/link.test.ts
import { testNetworkAdapter } from "@priemskiyyy/reach/testing";
import { expect, test } from "vitest";
import { link } from "src/link";
import type { LinkState } from "src/link";

const createFakeLink = () => {
  const listeners = new Set<(state: LinkState) => void>();
  let state: LinkState = { up: true, wifi: true };

  return {
    source: {
      read: () => Promise.resolve(state),
      subscribe: (listener: (next: LinkState) => void) => {
        listeners.add(listener);

        return () => {
          listeners.delete(listener);
        };
      },
    },
    change: () => {
      state = { up: !state.up, wifi: state.wifi };

      for (const listener of [...listeners]) {
        listener(state);
      }
    },
    count: () => listeners.size,
  };
};

test("the link adapter keeps the contract", async () => {
  const { passed } = await testNetworkAdapter(() => {
    const fake = createFakeLink();

    return {
      adapter: link(fake.source),
      change: fake.change,
      settle: () => new Promise((resolve) => setTimeout(resolve, 0)),
      subscriptionCount: fake.count,
    };
  });

  expect(passed).toHaveLength(7);
});
```

`testNetworkAdapter(createHarness)` runs seven checks, each on a fresh harness and its own Reach that is disposed however the check ends: creating and probing subscribes to nothing, opening declares a capability for every fact (and subscribes to something), every report is complete and within the declared capabilities, a change is reported, releasing removes every subscription without a cleanup throwing and nothing reports afterwards, a second session observes again, and a refresh reports what it read. It resolves with the names of the passed checks and rejects at the first failure with the check's name, the reason on `cause`. It needs no test runner and uses real time with two-second timeouts, so the fake must answer promptly. `settle` must wait until the fake has delivered everything it queued, including a `read()` promise.

Add a typechecked contracts file that assigns the real SDK to your structural type, so an SDK change that breaks the adapter fails to compile.

## Common Mistakes

### CRITICAL: Reporting an ambiguous answer as offline

Wrong:

```ts
import type { FieldObservation } from "@priemskiyyy/reach";

type ProviderState = { isInternetReachable: boolean | null };

export const readInternet = ({
  isInternetReachable,
}: ProviderState): FieldObservation<"online" | "offline"> => ({
  status: "current",
  value: isInternetReachable === true ? "online" : "offline",
  basis: "provider-report",
});
```

Correct:

```ts
import type { FieldObservation } from "@priemskiyyy/reach";

type ProviderState = { isInternetReachable: boolean | null };

export const readInternet = ({
  isInternetReachable,
}: ProviderState): FieldObservation<"online" | "offline"> => {
  if (isInternetReachable === null) {
    return { status: "unknown", reason: "source-ambiguous" };
  }

  return {
    status: "current",
    value: isInternetReachable ? "online" : "offline",
    basis: "provider-report",
  };
};
```

`null` means the provider has not decided. Turning it into `offline` makes every condition that requires the internet unmet and every banner say offline on a working network. An adapter is never stronger than its source. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Reading before subscribing

Wrong: `const state = await source.read(); source.subscribe(...)`. A change between the read and the subscription is lost until the next one. Subscribe first, then read through a slot from `context.reserve()`, so the event wins over the read it raced. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Touching the source before `open`

An adapter factory that subscribes, reads or registers listeners when it is called runs even when no Reach starts, and its listeners are never removed. Do everything in `open`, and register each listener's removal with `context.onDispose`. The conformance suite's first check fails on a subscription made before `open`. Source: src/testing/testNetworkAdapter.ts.

### HIGH: Building a report from a partial event

A change event that carries only the field that changed must not produce a report with the rest `unknown`, and must not patch an old report either: read the whole state and report it, or report from a full state object the event carries. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Declaring a fact unsupported and reporting it, or the reverse

A fact declared `{ support: "unsupported" }` must be reported `unsupported` on every emit, and only such a fact may be. A `current` fact's basis must be in its declared `bases`. Contradictions fail the conformance suite's third and seventh checks. Source: src/testing/testNetworkAdapter.ts.

### HIGH: Importing or configuring the SDK

An adapter that imports the provider pins its version, breaks on web builds and can reconfigure a module the application owns. Take it as an option typed structurally, call only what the adapter needs, and remove only its own listeners. Source: docs/writing-an-adapter.md#the-rules.

### MEDIUM: Throwing when the host lacks the source

Answer `false` from `available()` instead: Reach then runs with every fact `unsupported` for `source-unavailable`, which is what servers and web builds of native code need. Source: src/types/NetworkAdapter.ts.

### MEDIUM: Swallowing a failed read

A `read()` that rejects with no handler leaves the facts as they were. Pass the slot's `reportError` as the rejection handler so the supported facts become `error` until the next report. Source: docs/writing-an-adapter.md#the-rules.

## Completion

- `testNetworkAdapter` passes all seven checks against a fake that counts its listeners.
- A contracts file typechecks the real SDK against the structural provider type.
- Every fact appears in `capabilities`; every reported basis is declared.
- Ambiguous answers are `unknown` with a reason; nothing turns `null` into `false` or `offline`.
