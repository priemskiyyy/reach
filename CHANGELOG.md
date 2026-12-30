# Changelog

## @priemskiyyy/reach-expo-network 0.2.1 - 2026-12-30

- It takes the `expo-network` of Expo SDK 57 too. The mapping is the same. On that SDK, a read on Android before 10 answers in the same way without a network as after a failure, so an app that starts offline there stays `unknown` until an event says more.

## @priemskiyyy/reach 0.2.0 - 2026-12-30

- **Breaking:** `activity` takes the state of a Pulse as it is, `activity: pulse.state`. The type `Activity` is now an object, `{ phase: "foreground" | "background" | "unknown" }`, and no longer the bare text.

  To change over, delete your mapping of `AppState` or of the page's visibility, install `@priemskiyyy/pulse`, and start a Pulse before the Reach. The docs show it [for React Native](docs/react-native.md#pulse-as-the-activity-source) and [for the web](docs/integrations.md#pulse-the-activity-source). To keep a source of your own, let its `get` answer `{ phase }`. Without TypeScript, the bare text is taken without an error, and no automatic check runs then.

  In the web build of a React Native app, give the Pulse `browser()` from `@priemskiyyy/pulse/browser`: `reactNative()` stays `unknown` there without an error, and no automatic check runs.

  One thing is different from the mapping of `AppState` that the docs had: `inactive` on iOS, such as a system dialog or the control center, is now the foreground. It no longer pauses automatic checks, and the end of it is no return that ends older results.

## @priemskiyyy/reach-browser 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-expo-network 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-http 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-netinfo 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-react 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-solid 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-svelte 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-tanstack-query 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach-vue 0.2.0 - 2026-12-30

- Nothing changes in what it does. It needs `@priemskiyyy/reach` 0.2.

## @priemskiyyy/reach 0.1.1 - 2026-12-29

- `refresh()` answers `updated` or `unchanged` when a newer report says the same as the refresh, and `superseded` only when it says something else. With NetInfo, which tells its listeners what a refresh read, it was always `superseded`.
- A return to the foreground reads the source again although a refresh from before is still unanswered. Who waits for that one gets the new read.
- After a network change every monitored endpoint is checked, also when aborted checks have not given their slots back yet.
- A source that fails before its first report leaves a fact it never observes `unsupported`, and not `error`.
- When a listener disposes, the listeners behind it still hear the last value. A listener hears a result expire whatever the origin of the clock.
- A check never answers for a scope key that has changed without a notification, each new key triggers `scope-change` once, no automatic check starts on the activity of the session before, and the cleanups of a scope run after its session ended.
- An endpoint with the trigger `foreground` and without `network-change` is checked once more when the read of a return finds another network. That change ended the check of the return, and the endpoint stayed unknown.
- Monitoring goes on when a listener brings the application back to the foreground while the background is still ending its checks. The endpoints after that one stayed paused for good.
- An interval goes on after a check that never started because a listener changed the scope key first.
- A check whose scope key a listener changes as it starts sends nothing, also when the scope does not tell of its change.
- The `onError` of `createCondition` is called once the read is over, so it may repair what broke the evaluator or read the condition itself. That threw "A derived value depends on itself.", and the listeners did not hear of the next failure.
- The conformance suite catches an adapter that answers a change of its host with an error or a gap, so an adapter of your own can fail where it passed. It takes an adapter whose methods use `this`.

## @priemskiyyy/reach-solid 0.1.1 - 2026-12-29

- A provider with `start` keeps its lease when a signal changes that the scope or the activity reads.
- A change that the subscription itself brings is read. In Solid, a mount hook of the component reads the real value.

## @priemskiyyy/reach-svelte 0.1.1 - 2026-12-29

- A provider with `start` keeps its lease when a signal changes that the scope or the activity reads.
- A selection follows the refs and the state that its selector reads.
- A change that the subscription itself brings is read. In Solid, a mount hook of the component reads the real value.

## @priemskiyyy/reach-vue 0.1.1 - 2026-12-29

- A selection follows the refs and the state that its selector reads.
- A change that the subscription itself brings is read. In Solid, a mount hook of the component reads the real value.

## @priemskiyyy/reach-react 0.1.1 - 2026-12-29

- A condition or an observable whose methods use `this` works.

## @priemskiyyy/reach-browser 0.1.1 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/reach-expo-network 0.1.1 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/reach-http 0.1.1 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/reach-netinfo 0.1.1 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/reach-tanstack-query 0.1.1 - 2026-12-29

- Nothing changes in what it does. It has the version of the others.

## @priemskiyyy/reach 0.1.0 - 2026-12-14

- First release. `Reach` keeps one model of network evidence over one adapter: connection status, type and transports, internet status, cost and data preferences, each with the basis it rests on and when it was received.
- A missing fact is unknown, never `false`. Evidence is never upgraded: a browser hint is not internet, a provider report is not verification, and an ambiguous negative is not offline.
- `reach.condition()` derives a three-valued condition, `met`, `unmet` or `unknown` with its reasons, from requirements such as `{ internet: "online", metered: false }`. `all`, `any`, `not` and `createCondition` compose conditions without glitches.
- Leases: `start()` returns a lease, concurrent owners share one session, and the last release stops it. `dispose()` is terminal and settles everything pending.
- An adapter is `{ name, available, open }`. A host without the source, such as a server render, runs with every fact `unsupported` for the reason `source-unavailable` instead of failing.
- Reports keep their order: a reserved read never overwrites an event that came after it, and a change of connection status or type, or a gap, starts a new generation.
- Named endpoints with checks that are joined, bounded, timed out on the monotonic clock, superseded by network and scope changes, and expired on their own. A check receives `{ signal, scope }`. `monitor()` adds demand with triggers, a minimum interval, an optional interval with jitter, and foreground gating from an activity source.
- Passive diagnostics: a snapshot that keeps its identity while nothing changed, and events that cost nothing while nobody subscribes. Neither carries a scope key.
- `createMockNetwork`, `createMockEndpoint`, `createTestClock` and `observed` under `./mock`, and the `testNetworkAdapter` conformance suite under `./testing`.
- Errors are `ReachError`s with a `code`. Only misconfiguration and use after disposal throw.
- Ships the `reach-runtime`, `network-conditions`, `endpoint-checks`, `test-network` and `write-adapter` agent skills. `npx @tanstack/intent@latest install` adds guidance to load them to an agent config file.

## @priemskiyyy/reach-browser 0.1.0 - 2026-12-14

- First release. `browser()` reads `navigator.onLine` as a connection hint, and the Network Information API's type and data saver where each exists. Without a window it is unavailable.
- Hiding, freezing and restoring the page is an observation gap, and the page is read afresh when it returns.
- Requires `@priemskiyyy/reach` 0.1.
- Ships the `browser-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-netinfo 0.1.0 - 2026-12-14

- First release. `netInfo({ sdk, platform })` maps React Native NetInfo on iOS and Android conservatively: false reachability while connected stays unknown, only an explicit `none` is offline, and metering is Android's only.
- `internet: "ignore"` leaves NetInfo's reachability out of Reach, without claiming NetInfo stopped its own requests.
- NetInfo is borrowed: never configured, and only the adapter's own listener is removed. Anywhere but iOS and Android the adapter is unavailable.
- Requires `@priemskiyyy/reach` 0.1 and `@react-native-community/netinfo` 12.0.1.
- Ships the `netinfo-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-expo-network 0.1.0 - 2026-12-14

- First release. `expoNetwork({ sdk, platform })` maps `expo-network` per platform: a live iOS no-path event is offline, a negative iOS read stays unknown because a timed-out read answers the same, and Android's validated network is online.
- No cost field is reported, so a metering condition stays unknown. Anywhere but iOS and Android the adapter is unavailable.
- Requires `@priemskiyyy/reach` 0.1 and `expo-network` 58.0.1.
- Ships the `expo-network-adapter` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-http 0.1.0 - 2026-12-14

- First release. `http({ request, test, staleAfter })` defines an endpoint checked through the application's own client. The request receives the check's `{ signal, scope }`, resolves with parsed data, and `test` reads it with its type.
- A rejected request fails without claiming a response arrived. A throwing test is a probe error, never an unavailable endpoint. The deadline covers the test.
- Requires `@priemskiyyy/reach` 0.1.
- Ships the `http-endpoint` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-react 0.1.0 - 2026-12-14

- First release. `ReachProvider`, `useReach`, `useNetwork`, `useCondition` and `useEndpoint`, with inferred selectors and typed equality.
- The hooks observe only. The provider holds a runtime lease only with `start`, and never disposes the Reach.
- The server and the hydrating render read deterministic unknown snapshots.
- Requires `@priemskiyyy/reach` 0.1 and React 19.2.
- Ships the `react-reach` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-solid 0.1.0 - 2026-12-14

- First release. `ReachProvider`, `useReach`, `useNetwork`, `useCondition` and `useEndpoint` as accessors, with inferred selectors and typed equality.
- The primitives observe only. The provider holds a runtime lease only with `start`, and never disposes the Reach.
- The server and the render before mount read deterministic unknown snapshots.
- Requires `@priemskiyyy/reach` 0.1 and Solid 1.9.15.
- Ships the `solid-reach` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-vue 0.1.0 - 2026-12-14

- First release. `ReachProvider`, `useReach`, `useNetwork`, `useCondition` and `useEndpoint` as read-only computed refs, with inferred selectors and typed equality.
- The composables observe only. The provider holds a runtime lease only with `start`, and never disposes the Reach.
- The server and the render before mount read deterministic unknown snapshots.
- Requires `@priemskiyyy/reach` 0.1 and Vue 3.5.42.
- Ships the `vue-reach` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-svelte 0.1.0 - 2026-12-14

- First release. `ReachProvider`, `useReach`, `useNetwork`, `useCondition` and `useEndpoint`, read through `current`, with inferred selectors and typed equality.
- The utilities observe only. The provider holds a runtime lease only with `start`, and never disposes the Reach.
- The server and the render before mount read deterministic unknown snapshots.
- Ships its sources for the application's Svelte compiler. Requires `@priemskiyyy/reach` 0.1 and Svelte 5.57.
- Ships the `svelte-reach` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.

## @priemskiyyy/reach-tanstack-query 0.1.0 - 2026-12-14

- First release. `toOnlineEventListener(condition, { unknown })` turns a condition into the setup function TanStack Query's online manager installs, with `online`, `offline` or `preserve` for unknown.
- It publishes each Boolean once, subscribes before its first read, and publishes nothing after its cleanup.
- Requires `@priemskiyyy/reach` 0.1.
- Ships the `tanstack-query-online` agent skill. `npx @tanstack/intent@latest install` adds guidance to load it to an agent config file.
