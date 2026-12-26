import { createApp } from "src/laws/createApp.fixture";
import { findBroken } from "src/laws/findBroken.fixture";
import type { Act } from "src/laws/types/Act";
import type { Story } from "src/laws/types/Story";
import { flush } from "src/world/flush.fixture";

const END: Act = "dispose";

/** Plays one story and asks after each act. It always ends with the end, after which nothing may be left. */
export const playStory = async (story: Story) => {
  const app = createApp(story);

  for (const act of [...story.acts, END]) {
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
