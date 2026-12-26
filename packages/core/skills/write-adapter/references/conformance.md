# Conformance checks

`testNetworkAdapter(createHarness)` runs seven checks. Each runs on a fresh harness and its own Reach, which is disposed however the check ends:

1. Creating and probing the adapter subscribes to nothing.
2. Opening declares a capability for every fact, and subscribes to something.
3. Every report is complete and within the declared capabilities.
4. A change is reported as an observation. An error or a gap in its place fails.
5. Releasing removes every subscription without a cleanup throwing, and nothing reports afterwards.
6. A second session observes again.
7. A refresh reports what it read.

- It needs no test runner, and it uses real time with two-second timeouts, so the fake must answer promptly.
- `settle` must wait until the fake has delivered everything it queued, including a `read()` promise.
