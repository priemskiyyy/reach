# Server rendering and hydration

On the server and in the hydrating render, the hooks return deterministic snapshots:

- `useNetwork` returns the unknown network state.
- `useCondition` returns `unknown` with the reason `unobserved`.
- `useEndpoint` returns `unknown`, never checked and unscoped.

Server and client markup match, and the client renders the real state after hydration. The server needs no started Reach for this. Pass the module's Reach, which starts only on the client, and never start a shared one on the server (see reach-runtime).
