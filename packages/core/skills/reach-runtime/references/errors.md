# Error codes

Every error Reach creates is a `ReachError` with one of these codes. None of them says anything about the network: an offline device is state, never an error.

| Code                    | Raised when                                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `INVALID_CONFIGURATION` | invalid options at construction, an undefined endpoint name, or a binding hook outside its provider |
| `NOT_STARTED`           | `refresh()` or `check()` runs without a lease                                                       |
| `DISPOSED`              | thrown by `start()` or `monitor()` after disposal; rejects `refresh()`, `check()` and pending waits |
| `RELEASED`              | a lease is released before its source is ready                                                      |
| `ABORTED`               | the caller's own signal aborts its wait                                                             |
| `SUPERSEDED`            | the session, network or scope changes under an operation                                            |
| `SOURCE_ERROR`          | the adapter fails to open or refresh                                                                |
| `SOURCE_TIMEOUT`        | opening or refreshing takes longer than its timeout                                                 |
| `SCOPE_UNAVAILABLE`     | an endpoint check has no scope key; see endpoint-checks                                             |
| `PROBE_ERROR`           | an endpoint check throws instead of answering; see endpoint-checks                                  |
| `CAPACITY_EXHAUSTED`    | too many endpoint checks are still running; see endpoint-checks                                     |
| `EVALUATION_ERROR`      | a custom condition's evaluator or source throws; see network-conditions                             |
