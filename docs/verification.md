---
description: "What is verified for Reach and how: the specification's cases in tests, the adapters against fakes, a Chromium check, one run on an Android emulator and an iOS simulator, and the physical device and browser checks still to run."
---

# Verification matrix

Reach claims only what has been verified, and says how. Most of it is verified in process. The runs by hand are recorded below: an Android emulator and an iOS simulator on 2026-10-02, and [two phones](#run-on-two-phones) on 2026-12-28 and [with a Pulse](#the-same-phones-with-a-pulse) on 2026-12-29. What still needs a device or a real browser is listed here until someone runs it.

## Verified in the repository

| Area                     | How                                                                                                                                                                  |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Core runtime             | Unit tests named after the specification's cases, on a test clock, with the mock network and mock endpoint                                                           |
| Changing world           | A seeded fuzz of a fake operating system that changes between steps, judged by what it reported: not a device                                                        |
| What an application does | Every order of two calls, with one more inside of each callback, and long random stories of late answers, against the promises of these docs. Three calls each night |
| Planted mistakes         | A fixed test notices each of 99 mistakes that somebody could make in the core, the adapters and the bindings, also in CI                                             |
| Types and contracts      | `*.contracts.ts` files prove what must fail to compile, such as an empty requirement or an undefined endpoint                                                        |
| Adapters                 | Fakes modeled on each SDK's source, the shared conformance suite, and contracts against each SDK's real types                                                        |
| HTTP abort               | Node's `fetch` over a loopback server abandons the connection on a timeout and on a network change                                                                   |
| Browser adapter          | A Playwright check, which CI runs too: the tour takes Chromium offline and back                                                                                      |
| React                    | React Testing Library in jsdom, and a hydrated server render                                                                                                         |
| Packed packages          | Every tarball installs into a consumer without native SDKs, imports in Node and typechecks on TypeScript 5.8, 6 and 7                                                |
| Documentation            | Every TypeScript snippet here typechecks against the built packages                                                                                                  |
| Emulator, simulator      | By hand on 2026-10-02, not in CI: the Expo example over NetInfo and the HTTP endpoint, see [the run](#run-on-an-android-emulator-and-an-ios-simulator)               |

## Not yet verified

The [run on an emulator and a simulator](#run-on-an-android-emulator-and-an-ios-simulator) observed some of this once, on one emulator and one simulator. [Two phones](#run-on-two-phones) showed a part of it.

- Real cellular, a real captive portal, a VPN and OEM battery managers.
- Network transitions on iOS, Low Data Mode, and whether events still arrive after a restart on iOS.
- `@priemskiyyy/reach-expo-network` with Expo SDK 58, and on an iPhone while its network changes.
- Real browser `pagehide`, `freeze` and Network Information events, and the browser adapter on a device.
- React Native HTTP clients other than `fetch` honoring abort. `fetch` aborted a request at the deadline in the run.
- The Solid, Vue and Svelte bindings on a device.

## Scenarios that need a device or a browser

The specification's cases T135 to T144 cannot be proved in process. Where they stand:

| Case | Scenario                                           | Status                                                                                                                                                                               |
| ---- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| T135 | A captive portal answers with a redirect or HTML   | Simulated in the example, and on [two phones](#an-internet-that-does-not-answer) with a server that played one: the client fails to parse, the check fails, nothing says portal      |
| T136 | Wi-Fi is associated but the internet fails         | Simulated in the example. Seen on an Android emulator with an unreachable Private DNS, and on [two phones](#an-internet-that-does-not-answer) with a server in place of the internet |
| T137 | Airplane mode with Wi-Fi turned back on            | Seen on an Android emulator: Wi-Fi stayed up. Not on a physical device                                                                                                               |
| T138 | A private API reachable only through a VPN         | Needs a device; a manual check never requires public internet evidence                                                                                                               |
| T139 | A VPN toggles while the type stays Wi-Fi           | Needs a device; undetectable switches are a documented limit                                                                                                                         |
| T140 | A same-type Wi-Fi switch the SDK does not show     | Needs a device; simulated in the example through `invalidate()`                                                                                                                      |
| T141 | A service worker answers the health request        | Needs a browser; excluding the route is documented, `no-store` is not claimed to bypass it                                                                                           |
| T142 | CORS or CSP blocks the endpoint                    | Needs a browser; a blocked request is a failed check, never a server outage                                                                                                          |
| T143 | A native HTTP option differs from browser behavior | Needs a device                                                                                                                                                                       |
| T144 | A native source stopped and started repeatedly     | Five lease cycles on an emulator and a simulator, see the run. Not on a physical device                                                                                              |

## Run on an Android emulator and an iOS simulator

Recorded on 2026-10-02, by one person, by hand. The Expo example ran as Release builds on one Android emulator and one iOS simulator, against the local fixture server. It is evidence that `@priemskiyyy/reach-netinfo` and `@priemskiyyy/reach-http` ran there, and nothing more. No physical device was used, and nothing below says anything about one.

| Part     | Android                                                                    | iOS                                                    |
| -------- | -------------------------------------------------------------------------- | ------------------------------------------------------ |
| Device   | Pixel_10 emulator, API 36 (android-36.1, google_apis_playstore, arm64)     | iPhone 17e simulator, iOS 26.5, Xcode 26.6             |
| App      | the Expo example (`examples/expo`), a Release build, Expo SDK 57.0.25      | the same                                               |
| Runtime  | React Native 0.86.3, Hermes, new architecture                              | the same                                               |
| Source   | `@priemskiyyy/reach-netinfo` over `@react-native-community/netinfo` 12.0.1 | the same                                               |
| Endpoint | `@priemskiyyy/reach-http` against the fixture server in `examples/server`  | the same                                               |
| Network  | airplane mode, Wi-Fi and mobile data toggled on the emulator               | shared the Mac's network, and no change was made to it |

### Android emulator

| Step                                                | What was seen                                                                                                                                                                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Launch                                              | Connected, Wi-Fi, on the native path. Internet Online, as a provider report. Metered No, on the native path. Transports and expensive unsupported. It matched `dumpsys connectivity`.                                            |
| Airplane mode on                                    | Disconnected, type None, internet Offline on the native path, stamped in the same second. Metered became Unknown, not No. The API endpoint went Unknown and Stale and no automatic check ran. A manual `check()` ran and failed. |
| Airplane mode off                                   | Disconnected at 1 s. Connected, with internet Online, at 6 s after the command. The endpoint check passed within 9 s.                                                                                                            |
| Wi-Fi off, mobile data on                           | Cellular and metered Yes, within 1 s. Wi-Fi came back about 6 s after it was enabled. Turning data off with Wi-Fi on changed nothing.                                                                                            |
| Wi-Fi enabled in airplane mode                      | It stayed up, which Android allows, and a later airplane mode toggle did not drop it.                                                                                                                                            |
| Wi-Fi with an unreachable Private DNS               | Connection Connected and internet Unknown, not Offline. The Online condition was Unknown. The endpoint, reached by IP, stayed Available. On restore the type showed Cellular briefly, then Wi-Fi, and Online was Met in 8 s.     |
| Metered Yes on Wi-Fi                                | Seen after reconnecting with `cmd wifi connect-network -m`. A change of metering alone was not tested.                                                                                                                           |
| Backgrounded, Wi-Fi off then on                     | No check ran in the background. One check ran within 1 s of the return to the foreground, with nothing touched, and the facts refreshed.                                                                                         |
| Endpoint failing, server restored in the background | After the return, the check passed within 1 s.                                                                                                                                                                                   |
| Check in flight, Wi-Fi cycled in the background     | The check was superseded and never committed. One check passed within 1 s after the return.                                                                                                                                      |
| Failure kinds                                       | A 6 s response failed with "no answer within 3 s", and the server saw the abort at about 3014 ms. A degraded API gave "answered, but not ready". Signed out gave Unknown and Never checked.                                      |
| Force-stop and relaunch                             | The initial read was correct, online and offline.                                                                                                                                                                                |
| Five lease cycles                                   | From a local harness: each returned to running, and a later Wi-Fi toggle reached the UI within 1 s.                                                                                                                              |

Logcat showed no fatal exception.

### iOS simulator

No network change was made, because a simulator shares the Mac's network.

| Step                        | What was seen                                                                                                                                                                                                                           |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Launch                      | Connected, Wi-Fi, on the native path. Internet Online, as a provider report. Transports, metered, expensive, Low Data Mode and data saver were unsupported or Unknown, as [the adapters page](adapters.md#what-each-one-can-tell) says. |
| Foreground, then background | In the foreground, 2 requests in 36 s at a 15 s interval. In the background for 40 s, none. Back in the foreground, 1 request within 2.5 s.                                                                                             |
| Request timeout             | The request aborted at about 3004 ms, and the server saw the abort.                                                                                                                                                                     |
| Five lease cycles           | Each returned to running.                                                                                                                                                                                                               |

### Observed in the example

- An Android Release build could not reach the example's http fixture server, because cleartext traffic is allowed only in the debug manifest. The same setup passed once `android:usesCleartextTraffic="true"` was added. iOS reached it through `NSAllowsLocalNetworking`. The [example's README](https://github.com/priemskiyyy/reach/tree/main/examples/expo#readme) says how to run it.
- The example worded a failed check that came from an HTTP error status, a 503, as "the request failed before any answer arrived", although the server had answered. The example's wording now covers an error status.
- The example's Unmetered condition asks for `constrained: false`, which NetInfo reports on neither platform, so it stayed Unknown on unmetered Wi-Fi. That follows from the adapter's capabilities and is now noted in the example's README.

### Observed and not explained

- A cold start with no network showed "Check #1 failed ... network changed since". The example calls `monitor()` right after `start()`, as [monitoring](monitoring.md) does, so a check can start before the first native report. That is a reading of the code, not something the run showed, and the example was not changed or run again.
- On iOS the monitor's generation advanced on the return to the foreground, and the facts' timestamps did not move. A report identical in every fact publishes nothing, and `Evidence` documents that a repeated report does not move `receivedAt`. Nothing more is known.

### Not run

Physical devices, real cellular, captive portals, VPN, OEM battery managers, network transitions on iOS, Low Data Mode, the browser adapter on a device, and the Solid, Vue and Svelte bindings on a device. Whether events still arrive after a restart on iOS was not checked.

`@priemskiyyy/reach-expo-network` was not run that day. It ran [later](#expo-network-on-a-simulator-an-emulator-and-two-phones).

One emulator, one simulator and one build do not make a timing guarantee. A time in the tables is what one run showed.

## Expo Network on a simulator, an emulator and two phones

On 2026-12-30 another app, with many libraries of this family in it, ran as a Release build on Expo SDK 57.0.23 with `expo-network` 57.0.3, on an iPhone 17 Pro simulator (iOS 26.5) and a Pixel_10 emulator (API 36, arm64). It had a Reach over Expo Network, and it asked NetInfo as well.

- **Both.** Two sessions, one after the other: each was `connected` with the type `wifi`, and NetInfo said the same.
- **iOS.** Each session heard an event of its own, so the module's monitor does start again. A listener that comes while another one is there hears no event at first, only changes.
- **Android.** Airplane mode read as `disconnected`, with the internet `offline`. After it the connection was `connected` again, first over mobile data and then over Wi-Fi, with the internet `online`.
- **Two phones.** The same app ran on an iPhone 12 Pro (iOS 18.3) and a Galaxy A14 (Android 15) that day. Both sessions were `connected` with the type `wifi`, as NetInfo said. The internet was `unknown` on the iPhone and `online` on the Galaxy. Without Wi-Fi the Galaxy was `disconnected` with the internet `offline`, and with Wi-Fi `connected` again.
- **Not seen.** A network that changes on iOS, and Expo SDK 58.

## Run on two phones

On 2026-12-28 the same example ran by hand, as Release builds, on an iPhone 12 Pro (iOS 18.3) and a Samsung Galaxy A14 (Android 15), against the fixture server on a computer. Cleartext HTTP was allowed in the Android build, because that server has no certificate.

- **Android.** Wi-Fi off read as offline and Wi-Fi on as online again. Wi-Fi that was lost in the background read as offline on the return. The endpoint was `unavailable` when its server stopped, `available` when it was back, and unknown after a sign-out. A start in airplane mode read as offline with an endpoint that was never checked, and as online after it.
- **iPhone.** The type was Wi-Fi, the endpoint `available`, and both stayed so after the background. No network change was made.
- **Not seen.** Mobile data, because the Android phone had no SIM card, and `@priemskiyyy/reach-expo-network`.

### The same phones with a Pulse

On 2026-12-29 the example ran on both phones as Release builds of commit `41e8d3f`, where the activity comes from a Pulse. A counter in front of the fixture server saw each check. The interval was 15 s.

| Step                                                                             | iPhone 12 Pro                                                                                           | Galaxy A14            |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | --------------------- |
| Notification Centre or the notification shade over the app for 18 s, then closed | The check of the interval came, and closing it made none                                                | The same              |
| 19 s in the background                                                           | One check 0.8 s after the command for the home screen, which takes about a second itself, and then none | No check              |
| Back in the app                                                                  | One check after 0.8 s, with the time of the command that opened it                                      | One check after 0.2 s |

### An internet that does not answer

On 2026-12-29 both phones also ran Release builds of commit `9a3b5fa` with a lab screen in place of the example's own, and with two Reaches over the same NetInfo: one with `internet: "reported"`, the default, and one with `"ignore"`. A server on the computer stood in for the internet. `NetInfo.configure` pointed `reachabilityUrl` at it, asked again 10 s after a good answer instead of 60, and on Android set `useNativeReachability: false`, so that NetInfo asked by itself there as it does on iOS. The same server answered for the endpoint.

The times count from the change on the server until `reported` changed. How long it takes depends on when NetInfo asks next.

| The server                          | `internet.status` becomes `unknown`, `source-ambiguous` | `online` again after the server answers |
| ----------------------------------- | ------------------------------------------------------- | --------------------------------------- |
| Answers 200 with a sign-in page     | iPhone 8.1 s, Galaxy 8.8 s                              | 1.3 s, 1.9 s                            |
| Redirects to that page              | 2.3 s, 3.1 s                                            | 2.6 s, 3.3 s                            |
| Answers 503                         | 3.7 s, 4.3 s                                            | 3.9 s, 4.7 s                            |
| Takes the request and never answers | 19.8 s, 20.7 s                                          | 12.9 s, 13.7 s                          |
| Is frozen with `kill -STOP`         | 14.9 s, 15.7 s                                          | At once after `kill -CONT`              |

In every row, on both phones:

- the connection stayed `connected` and `wifi`, in the same generation, and the internet was never `offline`;
- `internet.status` of the Reach with `"ignore"` stayed `unsupported`;
- the endpoint became `unavailable` at its next check.

Not run on a phone: a real captive portal, a loss of Wi-Fi on the iPhone, mobile data, Android's own reachability on a Wi-Fi without internet, and whether NetInfo goes on asking when every Reach ignores the answer.

## Ten minutes with a real phone

Everything else on this page waits until somebody has done this once, on an iPhone and on an Android phone with a SIM card. Take the [Expo example](https://github.com/priemskiyyy/reach/tree/main/examples/expo#readme) as a Release build, with the fixture server on a computer in the same Wi-Fi. Write down the phone, the OS version and what each step showed.

1. Open the app on Wi-Fi. It says connected, Wi-Fi, and online as a provider report.
2. Turn Wi-Fi off. It says cellular within seconds. On Android, metered says yes.
3. Turn airplane mode on. It says disconnected and offline, and the API is unknown. Turn it off again. Everything comes back by itself.
4. Turn airplane mode on, and Wi-Fi back on. It says connected and Wi-Fi.
5. Send the app to the background, turn Wi-Fi off and on, and come back after a minute. The facts are right within seconds, and the server saw one check and none in between.
6. Send it to the background and come back without any change. The API is checked once, and the facts stay.
7. Stop the server and wait for the next check. The API is unavailable, and the network is still online. Start it again. The API is available after the next interval.
8. Turn a VPN on and off. Write down what the type says.
9. On iOS, turn Low Data Mode on. Nothing may change, because NetInfo does not report it.
10. Close the app, open it without any network, and then turn Wi-Fi on. It recovers by itself.

With `@priemskiyyy/reach-expo-network`, on iOS, do one more: release the last lease, start again, and turn Wi-Fi off. If nothing changes, the events have not come back, see [its README](https://github.com/priemskiyyy/reach/tree/main/packages/adapters/expo-network#readme).

## The native checklist

A device verification records the OS and its version, the device model, the provider and its release, and the build configuration, then the result of each of these. The [run on an emulator and a simulator](#run-on-an-android-emulator-and-an-ios-simulator) covers part of it, noted beside each item. What the [two phones](#run-on-two-phones) showed is not marked.

- Wi-Fi without internet. Seen on an Android emulator through an unreachable Private DNS.
- Cellular fallback while Wi-Fi fails. Seen on an Android emulator: Wi-Fi off with mobile data on gave Cellular within 1 s. Real cellular was not run.
- Airplane mode, and airplane mode with Wi-Fi turned back on. Seen on an Android emulator.
- Recovery on returning to the foreground. Seen on an Android emulator after a network change, and on an iOS simulator with no network change.
- Attaching and detaching the listener repeatedly, and a Reach started, released and started again. Five lease cycles on an Android emulator and on an iOS simulator. On iOS, whether events still arrive after a restart was not checked.
- A switch between two Wi-Fi networks of the same type. Not run.
- On Android, a change of metering alone. On iOS, whether expense is reported at all. Each is marked supported, partially observable, unsupported or unverified. A change of metering alone was not tested on the emulator, and on the simulator expense read as unsupported. Neither was run on a physical device.

## The browser checklist

- A browser without the Network Information API, and one with it.
- A page controlled by a service worker.
- A health request denied by CORS.
- Developer tools' offline mode, and a real disconnection where practical. The first is one environment, not a substitute for real routing.
- Server rendering and hydration.
- Leaving the page and coming back through the back-forward cache.

No test contacts a public third-party endpoint: HTTP fixtures run locally. Anything involving a real captive portal or paid mobile data is for a maintainer to run by hand.
