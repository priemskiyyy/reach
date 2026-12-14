---
name: test-network
description: "Use when writing tests for code that uses @priemskiyyy/reach:
  driving a fake network, answering endpoint checks, moving time without
  sleeping, holding or failing the source's opening and refreshes, covering
  the unknown case of every decision, testing components over a fake Reach,
  and cleaning up between tests. Not for testing a network adapter against
  the contract (write-adapter)."
metadata:
  purpose: "Teach deterministic tests that drive a real Reach through the mock network, mock endpoint and test clock from @priemskiyyy/reach/mock, cover the unknown case of every decision, and leave no session, timer or lease behind."
  type: core
  library: "@priemskiyyy/reach"
  library_version: "0.1.0"
sources:
  - src/mock.ts
  - src/mock/createMockNetwork.ts
  - src/mock/createMockEndpoint.ts
  - src/mock/createTestClock.ts
  - priemskiyyy/reach:docs/testing.md
requires:
  - reach-runtime
---

# Testing code that uses Reach

Read reach-runtime first. `@priemskiyyy/reach/mock` gives a network you drive, an endpoint you answer and a clock you advance. A test runs the real Reach with no device, no network and no sleeps. Test your application's decisions, not Reach.

## Rules

- Build the Reach the way the application does, with the mock adapter, mock endpoints and the test clock (see Setup).
- Test every decision on met, unmet and unknown, with the reasons it shows (see Cover unknown and unsupported for every feature).
- Repeat every fact a test relies on in each `emit` (see Drive the network with `emit`).
- Await `ready` before `check()`, answer through the mock endpoint, and move time with the test clock (see Answer endpoint checks and move time).
- Dispose every Reach after each test (see Setup).

## Setup

```ts
// src/testNetwork.ts
import { Reach } from "@priemskiyyy/reach";
import {
  createMockEndpoint,
  createMockNetwork,
  createTestClock,
  observed,
} from "@priemskiyyy/reach/mock";
import { afterEach } from "vitest";

const created: Array<{ dispose: () => void }> = [];

afterEach(() => {
  created.splice(0).forEach((network) => network.dispose());
});

export const createTestNetwork = async () => {
  const mock = createMockNetwork({
    initial: {
      connection: {
        status: observed("connected", "native-path"),
        type: observed("wifi", "native-path"),
      },
      cost: { metered: observed(false, "native-metering") },
    },
  });

  const probe = createMockEndpoint({ staleAfter: 30_000 });
  const clock = createTestClock();

  const network = new Reach({
    adapter: mock.adapter,
    clock,
    endpoints: { api: probe.definition },
  });

  created.push(network);
  await network.start().ready;

  return { network, mock, probe, clock };
};
```

- The subpath resolves when `moduleResolution` is bundler, node16 or nodenext. Under the older `node` setting, the import fails with `TS2307`.
- Build the Reach the way the application does, with the mock adapter and the mock endpoint definitions in place of the real ones.
- Pass the test clock as `clock`, or Reach keeps using real time.

## Core Patterns

### Drive the network with `emit`

Use this when a test needs the network to report particular facts.

```ts
import { all } from "@priemskiyyy/reach";
import { observed } from "@priemskiyyy/reach/mock";
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("automatic upload waits on a metered link", async () => {
  const { network, mock } = await createTestNetwork();
  const unmetered = network.condition({ metered: false });

  expect(unmetered.get().status).toBe("met");

  mock.emit({ cost: { metered: observed(true, "native-metering") } });

  expect(unmetered.get()).toEqual({
    status: "unmet",
    reasons: [{ code: "mismatch", field: "cost.metered", endpoint: null }],
  });

  expect(all(unmetered).get().status).toBe("unmet");
});
```

- `emit(input)` reports one complete observation. A fact you leave out is unknown, exactly as with a real adapter, so `emit` replaces the whole report and never patches it.
- `observed(value, basis?)` builds a current fact, with the basis `custom` by default. The mock declares every basis for every fact.
- A report changes the source: the open session hears it now, and a later session opens on it.
- Without `initial`, nothing is reported until the first `emit`, and every fact stays `unobserved`.

### Cover unknown and unsupported for every feature

Use this when a feature decides on a condition, which is every time.

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("an unknown metering answer waits and says why", async () => {
  const { network, mock } = await createTestNetwork();
  const unmetered = network.condition({ metered: false });

  mock.emit({});

  expect(unmetered.get()).toEqual({
    status: "unknown",
    reasons: [{ code: "unobserved", field: "cost.metered", endpoint: null }],
  });

  mock.emit({ cost: { metered: { status: "unsupported" } } });

  expect(unmetered.get().reasons[0]?.code).toBe("unsupported");
});
```

- `mock.emit({})` makes every fact unknown.
- To reproduce a platform that never reports a fact, report it as `{ status: "unsupported" }`.
- Passing `capabilities` to `createMockNetwork` changes what `network.capabilities` says, not the reports.

### Answer endpoint checks and move time

Use this when a test checks an endpoint or depends on how old a result is.

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("a passed check expires after staleAfter", async () => {
  const { network, probe, clock } = await createTestNetwork();
  const api = network.endpoint("api");

  const checking = api.check();

  probe.pass();

  const { state } = await checking;

  expect(state.status).toBe("available");
  expect(probe.calls[0]?.context.signal.aborted).toBe(false);

  clock.advance(30_000);

  expect(api.state.get().freshness).toBe("stale");
  expect(api.available.get().status).toBe("unknown");
});
```

`createMockEndpoint(options)` takes every definition option except `check` and returns a `definition`. A check starts synchronously when the runtime runs, so start the Reach and await `ready` before `check()`, then answer.

| Endpoint control        | Does                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `pass()`                | answers the oldest pending check with pass                                           |
| `fail(reason?)`         | answers the oldest pending check with fail                                           |
| `inconclusive(reason?)` | answers the oldest pending check with inconclusive                                   |
| `throwNext(error)`      | makes the next check throw, which is a probe error                                   |
| `pending()`             | counts the unanswered checks                                                         |
| `calls`                 | each check that did not throw, with its `context` and its own `resolve` and `reject` |

A `context` holds the check's `signal` and `scope`. The three answers throw `No endpoint check is waiting.` when no check is pending.

| Clock control      | Does                                                                |
| ------------------ | ------------------------------------------------------------------- |
| `advance(ms)`      | moves both clocks and runs what falls due                           |
| `skip(ms)`         | moves both clocks without running a timer, like a suspended runtime |
| `setNow(ms)`       | moves the wall clock alone                                          |
| `runDue()`         | runs the timers already due                                         |
| `setRandom(value)` | fixes the monitoring jitter                                         |
| `pendingTimers()`  | counts the armed timers                                             |

`createTestClock()` drives every timer and time source in the Reach.

### Script the source's lifecycle

Use this when a test covers opening, refreshing, gaps or errors of the source itself.

```ts
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork } from "@priemskiyyy/reach/mock";
import { expect, test } from "vitest";

test("a source that never opens fails the lease", async () => {
  const mock = createMockNetwork({ open: "held" });
  const network = new Reach({ adapter: mock.adapter });
  const lease = network.start();

  expect(network.status.get().state).toBe("starting");

  mock.rejectOpen(new Error("no permission"));

  await expect(lease.ready).rejects.toMatchObject({ code: "SOURCE_ERROR" });
  expect(network.status.get().state).toBe("error");

  lease.release();
  expect(mock.stats().activeSessions).toBe(0);
  network.dispose();
});
```

| Control                                                             | Does                                                                  |
| ------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `open: "held"`, `resolveOpen()`, `rejectOpen(error)`                | holds opening until the test answers                                  |
| `failNextOpen(error)`                                               | the next opening throws                                               |
| `refresh: "held"`, `resolveRefresh(input?)`, `rejectRefresh(error)` | holds a refresh until the test answers                                |
| `refresh: "none"`                                                   | a source that cannot refresh: `refresh()` answers `unsupported`       |
| `reserve()`                                                         | a slower read that takes its place in the order now and reports later |
| `invalidate()`, `reportError(error)`                                | a gap (facts stale, new generation), a source error (facts `error`)   |
| `available: false`                                                  | a host without the source, as on a server                             |
| `stats()`                                                           | `opens`, `cleanups`, `activeSessions`, `refreshes`                    |

## Testing components

Render the component inside the binding's provider over a Reach built on the mock network, and drive the mock from the test. The React hooks read through `useSyncExternalStore`, so a change you emit inside `act` shows in the next render. See react-reach, vue-reach, solid-reach or svelte-reach for the provider and a component test.

## Common Mistakes

### HIGH: Mocking Reach or the hooks

Wrong:

```ts
import type { Condition } from "@priemskiyyy/reach";

export const unmetered: Condition = {
  get: () => ({ status: "met", reasons: [] }),
  subscribe: () => () => {},
};
```

Correct:

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("prefetch runs on an unmetered link", async () => {
  const { network } = await createTestNetwork();

  expect(network.condition({ metered: false }).get().status).toBe("met");
});
```

A hand-written condition or a mocked `useCondition` tests nothing Reach does: no reasons, no `unknown`, no expiry and no supersession. Drive a real Reach through the mock network and endpoint. Source: docs/testing.md.

### HIGH: Testing only the happy path

Wrong:

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("prefetch decides on metering", async () => {
  const { network } = await createTestNetwork();

  expect(network.condition({ metered: false }).get().status).toBe("met");
});
```

Correct:

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("prefetch waits when metering is unknown or unsupported", async () => {
  const { network, mock } = await createTestNetwork();
  const unmetered = network.condition({ metered: false });

  mock.emit({});
  expect(unmetered.get().status).toBe("unknown");

  mock.emit({ cost: { metered: { status: "unsupported" } } });
  expect(unmetered.get().status).toBe("unknown");
});
```

A feature that works on `met` can still coerce `unknown` wrongly. Keep the `met` test. Add `mock.emit({})` and an `unsupported` report for every decision, and a `fail` and a timeout for every endpoint. Source: docs/testing.md#testing-your-conditions.

### HIGH: Real time instead of the test clock

Wrong:

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("the API result goes stale", async () => {
  const { network, probe } = await createTestNetwork();
  const api = network.endpoint("api");
  const checking = api.check();

  probe.pass();
  await checking;
  await new Promise((resolve) => setTimeout(resolve, 30_000));

  expect(api.state.get().freshness).toBe("stale");
});
```

Correct:

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("the API result goes stale", async () => {
  const { network, probe, clock } = await createTestNetwork();
  const api = network.endpoint("api");
  const checking = api.check();

  probe.pass();
  await checking;
  clock.advance(30_000);

  expect(api.state.get().freshness).toBe("stale");
});
```

Sleeping until `staleAfter` passes makes slow, flaky tests, and timers keep running after the test. Pass `createTestClock()` as `clock` and `advance` it. Source: docs/testing.md#the-test-clock.

### HIGH: Leaking runtimes between tests

Wrong:

```ts
import { Reach } from "@priemskiyyy/reach";
import { createMockNetwork } from "@priemskiyyy/reach/mock";
import { expect, test } from "vitest";

test("the runtime runs over the mock", async () => {
  const network = new Reach({ adapter: createMockNetwork().adapter });

  await network.start().ready;

  expect(network.status.get().state).toBe("running");
});
```

Correct:

```ts
import { expect, test } from "vitest";
import { createTestNetwork } from "src/testNetwork";

test("the runtime runs over the mock", async () => {
  const { network } = await createTestNetwork();

  expect(network.status.get().state).toBe("running");
});
```

A Reach that is never disposed keeps its session, listeners and timers into the next test. `createTestNetwork` in Setup disposes every Reach in `afterEach`. In tests about lifetime, also assert that `mock.stats().activeSessions` is `0` after releasing. Source: src/mock/types/MockNetworkStats.ts.

### MEDIUM: Answering before the check started

`probe.pass()` throws when no check is waiting. While the runtime is idle, `check()` rejects with `NOT_STARTED`; while it is starting, the check waits. Await `network.start().ready` first. Source: src/mock/createMockEndpoint.ts.

### MEDIUM: Expecting `emit` to keep earlier facts

`mock.emit({ cost: { metered: observed(true) } })` after a report with a connection makes the connection unknown again. Repeat every fact the test relies on in each `emit`. Source: docs/testing.md#the-mock-network.

## Completion

- Run the tests. Each decision has tests for `met`, `unmet` and `unknown`, with the reasons it shows. If a status is missing, add a test with `mock.emit({})` or an `unsupported` report.
- Search the tests for `setTimeout`, `sleep` and fake timers. None waits on real time. If one does, pass the test clock and `advance` it.
- Search for `vi.mock` of Reach or a binding, and for hand-written `get` and `subscribe` objects. None replaces Reach. If one does, drive a real Reach through the mock network.
- Run the suite twice in one process. It passes both times, and lifetime tests assert `mock.stats().activeSessions` is `0`. If not, dispose every Reach in `afterEach`.
