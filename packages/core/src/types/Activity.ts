/**
 * Whether the application may run automatic checks now. Only `foreground`
 * admits them; `unknown` is not foreground, and none of the three says
 * anything about the network. The state of a Pulse from `@priemskiyyy/pulse`
 * is an observable of it, on the web and in React Native.
 *
 * @example
 * ```ts
 * import { Pulse } from "@priemskiyyy/pulse";
 * import { browser as page } from "@priemskiyyy/pulse/browser";
 *
 * const pulse = new Pulse({ adapter: page() });
 *
 * pulse.start();
 *
 * const network = new Reach({ adapter: browser(), activity: pulse.state });
 * ```
 */
export type Activity = { phase: "foreground" | "background" | "unknown" };
