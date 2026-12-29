import { PASSING, TIMEOUT } from "src/laws/constants.fixture";
import { createApp } from "src/laws/createApp.fixture";
import { findBroken } from "src/laws/findBroken.fixture";
import type { Act } from "src/laws/types/Act";
import type { App } from "src/laws/types/App";
import type { Story } from "src/laws/types/Story";
import { flush } from "src/world/flush.fixture";

const END: Act = "dispose";

const isMonitored = ({ reach, monitors, account, activity }: App) =>
  monitors.length > 0 &&
  account.get() !== null &&
  activity.get().phase === "foreground" &&
  reach.status.get().state === "running" &&
  reach.state.get().internet.status !== "offline";

/** docs/monitoring.md: an interval checks again from each completion. One act inside of a callback can cost one of the two rounds. */
const goesOn = async (app: App) => {
  if (!isMonitored(app)) {
    return true;
  }

  const api = app.probe.calls.length;
  const web = app.webChecks();

  for (const time of [PASSING + TIMEOUT, PASSING + TIMEOUT]) {
    app.clock.advance(time);
    await flush();
  }

  return (
    !isMonitored(app) || (app.probe.calls.length > api && app.webChecks() > web)
  );
};

/** Plays one story and asks after each act. It always ends with the end, after which nothing may be left. */
export const playStory = async (story: Story) => {
  const app = createApp(story);

  for (const act of [...story.acts, END]) {
    if (act === END && !(await goesOn(app))) {
      return {
        broken: "monitoring in the foreground goes on",
        callbacks: app.callbacks(),
      };
    }

    app.perform(act);
    await flush();

    const broken = findBroken(app);

    if (broken !== null) {
      return {
        broken: `${broken}, after "${act}"`,
        callbacks: app.callbacks(),
      };
    }
  }

  return { broken: null, callbacks: app.callbacks() };
};
