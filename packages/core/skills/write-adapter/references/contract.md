# The adapter contract

An adapter is a `NetworkAdapter`: a name, an availability probe and an `open` that starts one session.

| Part                   | Does                                                                                                                       |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `name`                 | appears in diagnostics and error messages                                                                                  |
| `available()`          | a cheap, synchronous probe of the host; `false` runs the Reach with every fact `unsupported` (reason `source-unavailable`) |
| `open(context)`        | starts a session: subscribes, reads, and returns the session or a promise of it                                            |
| session `native`       | what `network.native` exposes, usually the provider you were given                                                         |
| session `capabilities` | one entry per fact: `{ support: "unsupported" }` or `{ support: "supported", notifications, bases }`                       |
| session `refresh?`     | `({ signal, emit })`: read again and report; without it `network.refresh()` answers `unsupported`                          |

Opening is the only moment the adapter touches the source. A throwing `open` or a rejected promise fails the opening with `SOURCE_ERROR`. One slower than `timeouts.open` fails with `SOURCE_TIMEOUT`.

`open` receives a `NetworkAdapterContext`:

| Member               | Use                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `emit(observation)`  | report one complete observation now                                                                                       |
| `reserve()`          | take a place in the order now for a read that answers later; the slot has `emit` and `reportError`                        |
| `invalidate()`       | the source may have missed changes: every current fact goes stale and the generation advances                             |
| `reportError(error)` | the source broke: every fact it supports becomes `error` until the next report and the generation advances; never offline |
| `onDispose(cleanup)` | register a cleanup; the runtime runs every one when the session ends, even when one throws                                |

- A report that arrives after its session ended is ignored and counted as a late callback.
- A reserved slot's report loses to anything emitted after the slot was taken, so an event that arrived during a slow read wins over the read.

The basis of a current fact says what kind of evidence it is:

| Basis                  | For                                     |
| ---------------------- | --------------------------------------- |
| `provider-report`      | a provider's own answer                 |
| `native-path`          | the operating system's network path     |
| `native-validation`    | the operating system's validation of it |
| `native-metering`      | the operating system's metering flag    |
| `native-expense`       | the operating system's expense flag     |
| `browser-hint`         | a browser's hint                        |
| `user-data-preference` | the user's data settings                |
| `custom`               | anything else                           |
