import type { Act } from "src/laws/types/Act";
import type { Story } from "src/laws/types/Story";

const EVERYWHERE: Act[] = [
  "start",
  "release",
  "check",
  "give up",
  "monitor",
  "stop monitoring",
  "invalidate",
  "refresh",
  "sign in",
  "sign out",
  "sign in untold",
  "to the background",
  "to the foreground",
  "wifi",
  "no path",
  "gap",
  "source error",
  "pass",
  "fail",
  "throw",
  "time",
  "dispose",
];

/** Everything that can happen, with the answers of a source only where it waits for one. */
export const listActs = (open: Story["open"]): Act[] =>
  open === "held"
    ? [...EVERYWHERE, "source opens", "source refuses"]
    : EVERYWHERE;
