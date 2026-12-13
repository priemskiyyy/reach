# Reach skill spec

Reach keeps one application-owned model of network evidence: what a source reported, on what basis and how long ago, plus checks of your own endpoints that happen only on demand. The skills teach agents to subscribe instead of copying or polling, to own the lifecycle of one Reach, to decide with three-valued conditions instead of an isOnline flag, to check endpoints through check() or a held monitor(), and to respect what each adapter can and cannot report.

## Domains

| Domain                      | Description                                                                                                    | Skills                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Running Reach               | One Reach per application, its leases, state, evidence, activity, diagnostics and errors.                      | reach-runtime                                                         |
| Deciding with conditions    | Three-valued conditions on facts and endpoints, and each feature's choice for unknown.                         | network-conditions                                                    |
| Checking your endpoints     | Checks of your own services on demand or while monitored, their freshness and scopes, and the HTTP definition. | endpoint-checks, http-endpoint                                        |
| Network sources             | The browser, NetInfo and Expo Network adapters, and writing a new one.                                         | write-adapter, browser-adapter, netinfo-adapter, expo-network-adapter |
| Reading Reach in components | The React, Vue, Solid and Svelte bindings over one Reach.                                                      | react-reach, vue-reach, solid-reach, svelte-reach                     |
| Integrations                | Feeding Reach conditions to other libraries.                                                                   | tanstack-query-online                                                 |
| Testing                     | Tests for code that uses Reach, over the mock network, endpoint and clock.                                     | test-network                                                          |

## Skill Inventory

| Skill                 | Type        | Domain             | Package                        | Failure modes |
| --------------------- | ----------- | ------------------ | ------------------------------ | ------------- |
| reach-runtime         | core        | runtime            | packages/core                  | 9             |
| network-conditions    | core        | conditions         | packages/core                  | 8             |
| endpoint-checks       | core        | endpoints          | packages/core                  | 8             |
| test-network          | core        | testing            | packages/core                  | 6             |
| write-adapter         | core        | sources            | packages/core                  | 8             |
| http-endpoint         | core        | endpoints          | packages/adapters/http         | 6             |
| browser-adapter       | core        | sources            | packages/adapters/browser      | 5             |
| netinfo-adapter       | core        | sources            | packages/adapters/netinfo      | 6             |
| expo-network-adapter  | core        | sources            | packages/adapters/expo-network | 5             |
| react-reach           | framework   | framework-bindings | packages/react                 | 8             |
| vue-reach             | framework   | framework-bindings | packages/vue                   | 6             |
| solid-reach           | framework   | framework-bindings | packages/solid                 | 5             |
| svelte-reach          | framework   | framework-bindings | packages/svelte                | 5             |
| tanstack-query-online | composition | integrations       | packages/tanstack-query        | 4             |

## Failure Mode Inventory

### reach-runtime (9 failure modes)

| #   | Mistake                                                   | Priority | Source                                                |
| --- | --------------------------------------------------------- | -------- | ----------------------------------------------------- |
| 1   | One started Reach shared by server requests               | CRITICAL | docs/server-rendering.md                              |
| 2   | Copying the state once, or polling it                     | HIGH     | src/types/ObservableValue.ts, docs/mental-model.md    |
| 3   | Expecting the listener to receive the value, or to replay | HIGH     | src/types/ObservableValue.ts                          |
| 4   | Never starting the runtime                                | HIGH     | docs/lifecycle.md                                     |
| 5   | Treating `lease.ready` or `status` as connectivity        | HIGH     | src/types/RuntimeLease.ts, src/types/RuntimeStatus.ts |
| 6   | Disposing to stop for a while                             | HIGH     | docs/lifecycle.md#disposal                            |
| 7   | Creating a Reach per component or per call                | HIGH     | docs/getting-started.md#create-the-reach              |
| 8   | Reading `null` cost facts as false                        | MEDIUM   | src/types/NetworkState.ts                             |
| 9   | Configuring the SDK through `network.native`              | MEDIUM   | docs/native-access.md                                 |

### network-conditions (8 failure modes)

| #   | Mistake                                                | Priority | Source                                                                         |
| --- | ------------------------------------------------------ | -------- | ------------------------------------------------------------------------------ |
| 1   | Coercing a condition into one Boolean                  | HIGH     | docs/unknown.md#do-not-coerce                                                  |
| 2   | Requiring a fact the platform never reports            | HIGH     | docs/adapters.md#what-each-one-can-tell                                        |
| 3   | Reading a link as internet                             | HIGH     | docs/mental-model.md#facts                                                     |
| 4   | An offline banner on unknown                           | HIGH     | docs/unknown.md#common-choices                                                 |
| 5   | Treating an endpoint failure as offline                | HIGH     | docs/troubleshooting.md#why-did-a-failed-api-check-not-mark-the-device-offline |
| 6   | An evaluator that reads observables it did not declare | HIGH     | src/utils/createCondition.ts                                                   |
| 7   | Expecting `not` to answer unknown                      | MEDIUM   | src/utils/not.ts                                                               |
| 8   | Creating and subscribing to conditions in a hot path   | MEDIUM   | src/utils/Reach.ts                                                             |

### endpoint-checks (8 failure modes)

| #   | Mistake                                                         | Priority | Source                                                                         |
| --- | --------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------ |
| 1   | Expecting observers to check                                    | HIGH     | docs/monitoring.md#demand-not-a-scheduler                                      |
| 2   | Polling or retrying with a timer                                | HIGH     | docs/monitoring.md                                                             |
| 3   | Treating a rejection as unavailability, or leaving it unhandled | HIGH     | docs/endpoints.md#check                                                        |
| 4   | Monitoring without an activity source                           | HIGH     | src/utils/internal/endpoints/resolveEndpoint.ts                                |
| 5   | A monitor nobody releases                                       | HIGH     | src/types/EndpointHandle.ts                                                    |
| 6   | One account's result answering for another                      | HIGH     | docs/endpoints.md#scopes                                                       |
| 7   | Expecting a passed check to guarantee the next request          | MEDIUM   | docs/endpoints.md#what-an-endpoint-cannot-tell-you                             |
| 8   | Checks that ignore their signal                                 | MEDIUM   | docs/troubleshooting.md#why-did-capacity-become-exhausted-after-ignored-aborts |

### test-network (6 failure modes)

| #   | Mistake                                | Priority | Source                                  |
| --- | -------------------------------------- | -------- | --------------------------------------- |
| 1   | Mocking Reach or the hooks             | HIGH     | docs/testing.md                         |
| 2   | Testing only the happy path            | HIGH     | docs/testing.md#testing-your-conditions |
| 3   | Real time instead of the test clock    | HIGH     | docs/testing.md#the-test-clock          |
| 4   | Leaking runtimes between tests         | HIGH     | src/mock/types/MockNetworkStats.ts      |
| 5   | Answering before the check started     | MEDIUM   | src/mock/createMockEndpoint.ts          |
| 6   | Expecting `emit` to keep earlier facts | MEDIUM   | docs/testing.md#the-mock-network        |

### write-adapter (8 failure modes)

| #   | Mistake                                                       | Priority | Source                               |
| --- | ------------------------------------------------------------- | -------- | ------------------------------------ |
| 1   | Reporting an ambiguous answer as offline                      | CRITICAL | docs/writing-an-adapter.md#the-rules |
| 2   | Reading before subscribing                                    | HIGH     | docs/writing-an-adapter.md#the-rules |
| 3   | Touching the source before `open`                             | HIGH     | src/testing/testNetworkAdapter.ts    |
| 4   | Building a report from a partial event                        | HIGH     | docs/writing-an-adapter.md#the-rules |
| 5   | Declaring a fact unsupported and reporting it, or the reverse | HIGH     | src/testing/testNetworkAdapter.ts    |
| 6   | Importing or configuring the SDK                              | HIGH     | docs/writing-an-adapter.md#the-rules |
| 7   | Throwing when the host lacks the source                       | MEDIUM   | src/types/NetworkAdapter.ts          |
| 8   | Swallowing a failed read                                      | MEDIUM   | docs/writing-an-adapter.md#the-rules |

### http-endpoint (6 failure modes)

| #   | Mistake                                          | Priority | Source                                                                         |
| --- | ------------------------------------------------ | -------- | ------------------------------------------------------------------------------ |
| 1   | A request that resolves on an error status       | CRITICAL | src/http.ts, docs/http.md#with-fetch                                           |
| 2   | Dropping the signal                              | HIGH     | docs/troubleshooting.md#why-did-capacity-become-exhausted-after-ignored-aborts |
| 3   | A test that throws                               | HIGH     | src/http.ts                                                                    |
| 4   | Fetching a token or account inside the request   | HIGH     | docs/http.md#the-request                                                       |
| 5   | Catching the failure inside the request          | MEDIUM   | src/utils/sendRequest.ts                                                       |
| 6   | A health route a cache or service worker answers | MEDIUM   | docs/http.md#the-health-endpoint                                               |

### browser-adapter (5 failure modes)

| #   | Mistake                                         | Priority | Source                                              |
| --- | ----------------------------------------------- | -------- | --------------------------------------------------- |
| 1   | Requiring the internet on the web               | HIGH     | src/utils/readBrowserObservation.ts                 |
| 2   | Reading `navigator.onLine` beside Reach         | HIGH     | src/browser.ts                                      |
| 3   | Treating a connected browser as online          | HIGH     | packages/adapters/browser/README.md#what-it-reports |
| 4   | Inferring the transport from the effective type | MEDIUM   | packages/adapters/browser/README.md#what-it-reports |
| 5   | Reading data saver as metered                   | MEDIUM   | src/utils/readSaveData.ts                           |

### netinfo-adapter (6 failure modes)

| #   | Mistake                                                   | Priority | Source                                               |
| --- | --------------------------------------------------------- | -------- | ---------------------------------------------------- |
| 1   | Treating a false reachability as offline                  | CRITICAL | src/utils/readNetInfoInternet.ts                     |
| 2   | Reading NetInfo beside Reach                              | HIGH     | docs/adapters.md#what-the-table-means-for-you        |
| 3   | Expecting metering on iOS                                 | HIGH     | src/utils/getNetInfoCapabilities.ts                  |
| 4   | Omitting the activity source                              | HIGH     | docs/react-native.md#appstate-as-the-activity-source |
| 5   | Expecting `internet: "ignore"` to stop NetInfo's requests | MEDIUM   | packages/adapters/netinfo/README.md#options          |
| 6   | Requiring low data mode                                   | MEDIUM   | src/utils/readNetInfoObservation.ts                  |

### expo-network-adapter (5 failure modes)

| #   | Mistake                                               | Priority | Source                                      |
| --- | ----------------------------------------------------- | -------- | ------------------------------------------- |
| 1   | Reading `useNetworkState` beside Reach                | HIGH     | src/utils/readExpoInternet.ts               |
| 2   | Gating a feature on metering                          | HIGH     | src/utils/getExpoCapabilities.ts            |
| 3   | Requiring the internet on iOS                         | HIGH     | src/utils/readExpoInternet.ts               |
| 4   | Installing it on Expo SDK 57                          | HIGH     | packages/adapters/expo-network/package.json |
| 5   | Expecting a refresh to confirm a disconnection on iOS | MEDIUM   | src/utils/trustsNoPath.ts                   |

### react-reach (8 failure modes)

| #   | Mistake                                  | Priority | Source                                   |
| --- | ---------------------------------------- | -------- | ---------------------------------------- |
| 1   | Mirroring Reach into state               | HIGH     | src/hooks/internal/useSelectedValue.ts   |
| 2   | Checking or monitoring during render     | HIGH     | docs/react.md#side-effects-stay-yours    |
| 3   | Disposing the Reach in an effect cleanup | HIGH     | src/context/ReachProvider.tsx            |
| 4   | Creating the Reach in a component        | HIGH     | docs/getting-started.md#create-the-reach |
| 5   | Expecting the hooks to check             | HIGH     | docs/react.md                            |
| 6   | Looking up endpoints through context     | MEDIUM   | src/types/ReachNetwork.ts                |
| 7   | A selector that builds a new object      | MEDIUM   | src/utils/createSelection.ts             |
| 8   | Creating a condition in render           | MEDIUM   | packages/core/src/utils/Reach.ts         |

### vue-reach (6 failure modes)

| #   | Mistake                                 | Priority | Source                                       |
| --- | --------------------------------------- | -------- | -------------------------------------------- |
| 1   | Copying `.value` out of the ref         | HIGH     | src/composables/internal/useSelectedValue.ts |
| 2   | Calling composables outside setup       | HIGH     | src/composables/internal/useSelectedValue.ts |
| 3   | Checking or monitoring in setup         | HIGH     | docs/vue.md                                  |
| 4   | Disposing the Reach on unmount          | HIGH     | src/context/ReachProvider.ts                 |
| 5   | Writing to the ref                      | MEDIUM   | src/composables/useNetwork.ts                |
| 6   | Looking up endpoints through `useReach` | MEDIUM   | src/types/ReachNetwork.ts                    |

### solid-reach (5 failure modes)

| #   | Mistake                                         | Priority | Source                                      |
| --- | ----------------------------------------------- | -------- | ------------------------------------------- |
| 1   | Calling the accessor once in the component body | HIGH     | src/primitives/internal/useSelectedValue.ts |
| 2   | Creating primitives without an owner            | HIGH     | src/primitives/internal/useSelectedValue.ts |
| 3   | Monitoring or checking in the component body    | HIGH     | docs/solid.md                               |
| 4   | Disposing the Reach in `onCleanup`              | HIGH     | src/context/ReachProvider.ts                |
| 5   | Looking up endpoints through `useReach`         | MEDIUM   | src/types/ReachNetwork.ts                   |

### svelte-reach (5 failure modes)

| #   | Mistake                                            | Priority | Source                                            |
| --- | -------------------------------------------------- | -------- | ------------------------------------------------- |
| 1   | Destructuring `current`                            | HIGH     | src/utilities/internal/useSelectedValue.svelte.ts |
| 2   | Calling utilities outside component initialization | HIGH     | src/utilities/internal/useSelectedValue.svelte.ts |
| 3   | Monitoring or checking at the top of the script    | HIGH     | docs/svelte.md                                    |
| 4   | Disposing the Reach in `onDestroy`                 | HIGH     | src/context/ReachProvider.svelte                  |
| 5   | Looking up endpoints through `useReach`            | MEDIUM   | src/types/ReachNetwork.ts                         |

### tanstack-query-online (4 failure modes)

| #   | Mistake                                            | Priority | Source                                         |
| --- | -------------------------------------------------- | -------- | ---------------------------------------------- |
| 1   | Passing an endpoint's availability                 | HIGH     | docs/tanstack-query.md#do-not-pass-an-endpoint |
| 2   | `unknown: "offline"` on a fact that is never known | HIGH     | src/utils/readOnline.ts                        |
| 3   | Installing it in a component                       | HIGH     | docs/tanstack-query.md                         |
| 4   | Expecting the listener to start the Reach          | MEDIUM   | src/toOnlineEventListener.ts                   |

## Tensions

| Tension                                | Skills                                                                 | Agent implication                                                                                                                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unknown waits, but Query stays online  | network-conditions ↔ tanstack-query-online                             | An agent that carries the wait-on-unknown rule into the online manager passes `unknown: "offline"` and pauses every query on platforms that cannot report the fact, or before the Reach starts. |
| Observing is not checking              | endpoint-checks ↔ react-reach ↔ vue-reach ↔ solid-reach ↔ svelte-reach | An agent renders an endpoint's status and expects it to change; it stays never checked until something calls `check()` or holds `monitor()`.                                                    |
| A browser link is not the internet     | browser-adapter ↔ network-conditions ↔ tanstack-query-online           | An agent requires `{ internet: "online" }` on the web and gets unknown forever, or treats `{ connection: "connected" }` as proof that requests will succeed.                                    |
| The first read differs across bindings | react-reach ↔ vue-reach ↔ solid-reach ↔ svelte-reach                   | Carrying the React habit of reading a value once in the component body to the other bindings copies the unknown snapshot forever.                                                               |
| Metering depends on the adapter        | netinfo-adapter ↔ expo-network-adapter                                 | Switching an app from NetInfo to Expo Network silently turns every metering condition into unknown on Android.                                                                                  |

## Cross-References

| From                  | To              | Reason                                                                                                         |
| --------------------- | --------------- | -------------------------------------------------------------------------------------------------------------- |
| http-endpoint         | endpoint-checks | The HTTP definition says what a check sends; endpoint-checks says when it runs and how long its result counts. |
| endpoint-checks       | http-endpoint   | Most endpoints are defined with `http()`, whose request must reject on unhealthy answers.                      |
| network-conditions    | endpoint-checks | An endpoint's `available` condition is unknown until something checks it.                                      |
| browser-adapter       | endpoint-checks | On the web, an endpoint is the only evidence that a service is reachable.                                      |
| netinfo-adapter       | reach-runtime   | The `AppState` activity source lives in reach-runtime's activity reference.                                    |
| expo-network-adapter  | netinfo-adapter | NetInfo covers Expo SDK 57 and metering on Android.                                                            |
| write-adapter         | test-network    | The conformance suite proves the adapter; the mock network tests the application.                              |
| test-network          | react-reach     | Component tests render the binding's provider over a Reach built on the mock network.                          |
| tanstack-query-online | browser-adapter | The condition to pass depends on what the platform's adapter reports.                                          |

## Subsystems & Reference Candidates

| Skill           | Subsystems                              | Reference candidates                                                       |
| --------------- | --------------------------------------- | -------------------------------------------------------------------------- |
| reach-runtime   | activity sources, diagnostics           | activity (references/activity.md), diagnostics (references/diagnostics.md) |
| endpoint-checks | monitoring policy, scopes               | none                                                                       |
| test-network    | mock network, mock endpoint, test clock | none                                                                       |

## Remaining Gaps

| Skill                | Question                                                         | Status |
| -------------------- | ---------------------------------------------------------------- | ------ |
| netinfo-adapter      | Confirm the NetInfo mapping on physical devices.                 | open   |
| expo-network-adapter | Run the Expo Network adapter on a device, emulator or simulator. | open   |
| vue-reach            | Check Vue and Svelte single-file component fences in CI.         | open   |
| reach-runtime        | A devtools panel.                                                | open   |

## Recommended Skill File Structure

- **Core skills:** reach-runtime, network-conditions, endpoint-checks, test-network, write-adapter, http-endpoint, browser-adapter, netinfo-adapter, expo-network-adapter
- **Framework skills:** react-reach, vue-reach, solid-reach, svelte-reach
- **Composition skills:** tanstack-query-online
- **Reference files:** reach-runtime (activity, diagnostics)

## Composition Opportunities

| Library                 | Integration points                                            | Composition skill needed?                         |
| ----------------------- | ------------------------------------------------------------- | ------------------------------------------------- |
| TanStack Query          | `onlineManager.setEventListener` with `toOnlineEventListener` | yes, tanstack-query-online                        |
| React Native `AppState` | the activity source                                           | no, covered by reach-runtime's activity reference |
| Your HTTP client        | `http({ request })`                                           | no, covered by http-endpoint                      |

## Coverage and batch history

### Batch 1, 2026-12-14, all packages 0.1.0, source revision 2cc30a8

- **Scope:** 14 skills across all ten packages: five in core (reach-runtime with activity and diagnostics references, network-conditions, endpoint-checks, test-network, write-adapter), one per adapter (http, browser, NetInfo, Expo Network), one per binding (React, Vue, Solid, Svelte) and tanstack-query-online. No package is left as a planned entry. Reach has no devtools package, so no devtools skill.
- **Sources:** every claim was read against the package sources and docs at the source revision; each failure mode cites the file or doc section it was checked against.
- **Decisions:**
  - Prerequisites in another package use the consumer form `@priemskiyyy/reach#<skill>`, because `requires` resolves bare names within the owning package only.
  - Activity sources and diagnostics are references of reach-runtime, not skills of their own: both are read only by someone already running a Reach.
  - Solid examples carry `/** @jsxImportSource solid-js */` so Intent checks them against Solid's JSX types; the skill says a Solid project sets this in tsconfig instead.
  - Binding examples show a failed check with `error instanceof Error ? error.message : ...`. Intent's validate resolves the bindings to their sources, where `ReachError` loses its type, so a `code` check would not compile there.
  - No fence is marked `no-check`; every wrong pattern compiles or is shown in prose.
- **Checks:**
  - `intent maintainer validate`: 14 skill files pass.
  - Every ts and tsx fence (81 in 16 files) also compiled under strict options (`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`) against the built packages; 0 diagnostics. Three mutations (a misspelled import, a misspelled method, a wrong option name) were reported with 22 diagnostics.
  - The Vue fences (2 single-file components) pass vue-tsc and the Svelte fences (5) pass svelte-check with 0 errors; a misspelled field and a wrong prop were reported by both.
  - The test-network, write-adapter (adapter and conformance suite) and React component examples ran under vitest: 6 tests pass. Separate runs confirmed that the mock network's `capabilities` option does not change reported evidence, that a Svelte utility outside a component throws, that a Solid primitive outside an owner stays subscribed, and that disposing during a check rejects it with `DISPOSED`.
  - An independent review of every claim against the sources found 14 statements to correct, all fixed: the server needs a Reach that never started rather than none, disposal rejects checks with `DISPOSED`, gaps and disposal make only current evidence stale, a custom condition passes on the evidence's own reason, `http` tests may return a promise, a failed refresh loses to a newer report, listener and cleanup errors are rethrown unwrapped and diagnostics listeners are not counted, only refused or signal-wrapped checks reject unhandled, a failed endpoint recovers on the next passing check, the mock endpoint records only checks that did not throw, the conformance suite detects early subscriptions, conditions are never `unsupported`, and a state mirror's cost is tearing and hydration, not a second render. docs/conditions.md, docs/endpoints.md, docs/lifecycle.md, docs/monitoring.md, docs/server-rendering.md, docs/testing.md, docs/writing-an-adapter.md and the browser README were corrected with them.
- **Remaining work:** confirm the NetInfo mapping on physical devices; run the Expo Network adapter on a device; check the Vue and Svelte single-file component fences in CI.
