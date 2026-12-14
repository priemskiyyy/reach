# Native access

Read a provider detail that Reach does not model through `network.native`.

```ts
import { network } from "src/network";

export const stopFollowingNative = network.native.subscribe(() => {
  console.info("The session's provider object", network.native.get());
});
```

- `network.native` is the adapter's own object for the current session, or `null` before one opens. It is `{ connection }` for the browser, and the module you passed for NetInfo and Expo Network.
- A value read through it has no basis, freshness or generation, and a new session can replace the object, so subscribe to `network.native` rather than caching it.
- Never configure the SDK or remove listeners through it.
