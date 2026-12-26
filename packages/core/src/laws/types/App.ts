import type { createApp } from "src/laws/createApp.fixture";

/** An application over Reach, as `createApp` builds it. */
export type App = ReturnType<typeof createApp>;
