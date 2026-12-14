---
name: write-adapter
description: "Use when connecting a network source that the shipped adapters
  do not cover to @priemskiyyy/reach: an SDK, a native module or a
  platform API. Covers opening and closing the source, reporting its facts
  honestly, keeping slow reads in order, saying what it can observe, refresh
  support, and proving the adapter with the conformance suite. Not for using
  the browser, NetInfo or Expo Network adapters, or faking the network in
  application tests (test-network)."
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

Read reach-runtime first. An adapter maps one source's reports onto Reach's facts, and nothing more: it decides nothing, retries nothing and keeps no history. The runtime owns the session, the ordering, the timeouts and the cleanup. The adapter reads, reports and removes its own listeners.

## Rules

- Touch the source only inside `open`, and register each listener's removal with `context.onDispose` (see Setup).
- Subscribe before you read, and report the read through a slot from `context.reserve()` (see Setup).
- Report all eight facts on every emit, from the source's whole state (see Report every fact on every emit).
- Report an ambiguous answer as unknown with a reason, never as a guess (see Report every fact on every emit).
- Declare a capability for every fact, and report only the bases you declared (see Report every fact on every emit).
- Take the provider as an argument typed structurally; never import or configure its SDK (see Setup).
- Prove the adapter with `testNetworkAdapter` (see Prove it with the conformance suite).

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

export const unsupported = {
  status: "unsupported",
} satisfies FieldObservation<never>;

export const CAPABILITIES = {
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

export const toObservation = (state: LinkState): NetworkObservation => ({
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

- Pass it like any other adapter: `new Reach({ adapter: link(source) })`. It takes the provider as an argument typed structurally, so it never imports or configures the SDK.
- Subscribing first means a change during the read is never lost.
- The slot takes its place in the order when you reserve it. An event emitted after that wins over the slower read it raced.
- The slot's `reportError` handles a failed read, so the supported facts become `error` instead of keeping their old values.
- Every listener's removal goes to `context.onDispose`, and the runtime runs each one when the session ends, even when one throws.
- Read [the adapter contract](references/contract.md) for every part of the adapter, its session and the context `open` receives.

## Core Patterns

### Report every fact on every emit

Use this when mapping one provider state onto a report.

```ts
import type { ConnectionType, FieldObservation } from "@priemskiyyy/reach";

type ProviderType = "wifi" | "cellular" | "unknown";

export const readType = (
  type: ProviderType,
): FieldObservation<ConnectionType> => {
  if (type === "unknown") {
    return { status: "unknown", reason: "source-ambiguous" };
  }

  return { status: "current", value: type, basis: "provider-report" };
};
```

Every `NetworkObservation` names all eight facts, and the type enforces it. Each one is a `FieldObservation`:

| Status        | Shape                                 | Use                                                            |
| ------------- | ------------------------------------- | -------------------------------------------------------------- |
| `current`     | `{ status: "current", value, basis }` | the source said it, on this basis                              |
| `unknown`     | `{ status: "unknown", reason? }`      | the source could not tell now; reason defaults to `unobserved` |
| `unsupported` | `{ status: "unsupported" }`           | the source can never observe it; declared unsupported too      |
| `error`       | `{ status: "error", reason? }`        | reading this fact failed; reason defaults to `source-error`    |

- Nothing keeps an earlier value: a fact you report `unknown` is unknown, even if a moment ago it was current.
- When the source is ambiguous, report `{ status: "unknown", reason: "source-ambiguous" }`, never a guess.
- Each basis you report must appear in that fact's declared `bases`. Core does not enforce this at runtime; the conformance suite does. Read [the adapter contract](references/contract.md) for which basis fits which evidence.

### Prove it with the conformance suite

Use this when the adapter compiles and you need to know it keeps the contract.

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

- `testNetworkAdapter(createHarness)` runs seven checks; read [conformance checks](references/conformance.md) for what each one proves and what the harness must do.
- It resolves with the names of the passed checks. It rejects at the first failure with the check's name, and the reason on `cause`.
- Add a typechecked contracts file that assigns the real SDK to your structural type, so an SDK change that breaks the adapter fails to compile.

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

Wrong:

```ts
import type { NetworkAdapterContext } from "@priemskiyyy/reach";
import { toObservation } from "src/link";
import type { LinkSource } from "src/link";

export const openLink = async (
  source: LinkSource,
  context: NetworkAdapterContext,
) => {
  context.emit(toObservation(await source.read()));
  context.onDispose(
    source.subscribe((state) => context.emit(toObservation(state))),
  );
};
```

Correct:

```ts
import type { NetworkAdapterContext } from "@priemskiyyy/reach";
import { toObservation } from "src/link";
import type { LinkSource } from "src/link";

export const openLink = (
  source: LinkSource,
  context: NetworkAdapterContext,
) => {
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
};
```

A change between the read and the subscription is lost until the next one. Subscribe first, then read through a slot from `context.reserve()`, so the event wins over the read it raced. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Touching the source before `open`

Wrong:

```ts
import type { NetworkAdapter } from "@priemskiyyy/reach";
import { CAPABILITIES, toObservation } from "src/link";
import type { LinkSource } from "src/link";

export const link = (source: LinkSource): NetworkAdapter<LinkSource> => {
  const firstRead = source.read();

  return {
    name: "link",
    available: () => true,
    open: async (context) => {
      context.emit(toObservation(await firstRead));

      return { native: source, capabilities: CAPABILITIES };
    },
  };
};
```

Correct:

```ts
import type { NetworkAdapter } from "@priemskiyyy/reach";
import { CAPABILITIES, toObservation } from "src/link";
import type { LinkSource } from "src/link";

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

    return { native: source, capabilities: CAPABILITIES };
  },
});
```

An adapter factory that subscribes, reads or registers listeners when it is called runs even when no Reach starts, and its listeners are never removed. Do everything in `open`, and register each listener's removal with `context.onDispose`. The conformance suite's first check fails on a subscription made before `open`. Source: src/testing/testNetworkAdapter.ts.

### HIGH: Building a report from a partial event

Wrong:

```ts
import type { NetworkAdapterContext } from "@priemskiyyy/reach";
import { toObservation } from "src/link";
import type { LinkState } from "src/link";

let last: LinkState = { up: true, wifi: false };

export const onWifiChange = (context: NetworkAdapterContext, wifi: boolean) => {
  last = { up: last.up, wifi };
  context.emit(toObservation(last));
};
```

Correct:

```ts
import type { NetworkAdapterContext } from "@priemskiyyy/reach";
import { toObservation } from "src/link";
import type { LinkSource } from "src/link";

export const onWifiChange = (
  context: NetworkAdapterContext,
  source: LinkSource,
) => {
  const read = context.reserve();

  source
    .read()
    .then((state) => read.emit(toObservation(state)), read.reportError);
};
```

A change event that carries only the field that changed must not produce a report with the rest `unknown`, and must not patch an old report either. Read the whole state and report it, or report from a full state object the event carries. Source: docs/writing-an-adapter.md#the-rules.

### HIGH: Declaring a fact unsupported and reporting it, or the reverse

Wrong:

```ts
import type { FieldCapability, FieldObservation } from "@priemskiyyy/reach";

export const capability = { support: "unsupported" } satisfies FieldCapability;

export const report = {
  status: "current",
  value: true,
  basis: "native-metering",
} satisfies FieldObservation<boolean>;
```

Correct:

```ts
import type { FieldCapability, FieldObservation } from "@priemskiyyy/reach";

export const capability = {
  support: "supported",
  notifications: "complete",
  bases: ["native-metering"],
} satisfies FieldCapability;

export const report = {
  status: "current",
  value: true,
  basis: "native-metering",
} satisfies FieldObservation<boolean>;
```

A fact declared `{ support: "unsupported" }` must be reported `unsupported` on every emit, and only such a fact may be. A `current` fact's basis must be in its declared `bases`. Contradictions fail the conformance suite's third and seventh checks. Source: src/testing/testNetworkAdapter.ts.

### HIGH: Importing or configuring the SDK

Wrong:

```ts
import NetInfo from "@react-native-community/netinfo";

NetInfo.configure({ reachabilityShouldRun: () => false });

export type NetInfoOptions = { netInfo: typeof NetInfo };
```

Correct:

```ts
type NetInfoState = { isConnected: boolean | null; type: string };

type NetInfoModule = {
  fetch: () => Promise<NetInfoState>;
  addEventListener: (listener: (state: NetInfoState) => void) => () => void;
};

export type NetInfoOptions = { netInfo: NetInfoModule };
```

An adapter that imports the provider pins its version, breaks on web builds and can reconfigure a module the application owns. Take it as an option typed structurally, call only what the adapter needs, and remove only its own listeners. Source: docs/writing-an-adapter.md#the-rules.

### MEDIUM: Throwing when the host lacks the source

Answer `false` from `available()` instead. Reach then runs with every fact `unsupported` for `source-unavailable`, which is what servers and web builds of native code need. Source: src/types/NetworkAdapter.ts.

### MEDIUM: Swallowing a failed read

A `read()` that rejects with no handler leaves the facts as they were. Pass the slot's `reportError` as the rejection handler, so the supported facts become `error` until the next report. Source: docs/writing-an-adapter.md#the-rules.

## Completion

- Run the conformance test. `testNetworkAdapter` passes all seven checks against a fake that counts its listeners. If a check fails, its name and `cause` say which rule broke; [conformance checks](references/conformance.md) lists them.
- Run the typechecker over the contracts file. The real SDK assigns to the structural provider type. If it does not, update the structural type and the adapter together.
- Read `capabilities` beside the reports. Every fact appears, and every reported basis is declared. If not, declare it or report the fact `unsupported`.
- Search the adapter for `?? false`, `=== true ?` and `: "offline"`. No ambiguous answer becomes `false` or offline. If one does, report it `unknown` with a reason.
