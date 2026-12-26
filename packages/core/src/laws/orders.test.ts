import { listActs } from "src/laws/listActs.fixture";
import { listOrders } from "src/laws/listOrders.fixture";
import { playStory } from "src/laws/playStory.fixture";
import type { Story } from "src/laws/types/Story";
import { expect, test } from "vitest";

/*
 * Every short order, and not only the ones that a generator likes: src/world plays long random stories
 * of what a source does, and this one plays all short ones of what an application does, also from
 * inside of a callback.
 *
 * REACH_DEPTH says how long the orders are. Each step more takes about twenty times longer.
 */
const DEPTH = Number.parseInt(process.env["REACH_DEPTH"] ?? "2", 10);

/** The orders of the night take minutes. */
const PATIENCE = { timeout: 1_800_000 };

/** Where the short orders begin: a story of three steps alone hardly gets to a check that runs. */
const BEGINNINGS: Pick<Story, "open" | "acts">[] = [
  { open: "sync", acts: [] },
  { open: "sync", acts: ["start", "check"] },
  { open: "sync", acts: ["start", "monitor"] },
  { open: "sync", acts: ["start", "monitor", "pass", "check"] },
  { open: "held", acts: ["monitor", "start", "check"] },
];

const expectPromises = async (story: Story) => {
  const { broken, callbacks } = await playStory(story);

  if (broken !== null) {
    expect.fail(`${broken}: ${JSON.stringify(story)}`);
  }

  return callbacks;
};

test.each(BEGINNINGS)(
  "T105 T158 T159 every order after $acts keeps every promise, $open",
  PATIENCE,
  async ({ open, acts }) => {
    for (const order of listOrders(listActs(open), DEPTH)) {
      await expectPromises({ open, acts: [...acts, ...order], inside: null });
    }
  },
);

test.each(BEGINNINGS)(
  "T053 T099 whatever is done inside any callback after $acts keeps every promise, $open",
  PATIENCE,
  async ({ open, acts }) => {
    for (const order of listOrders(listActs(open), DEPTH - 1)) {
      const story = { open, acts: [...acts, ...order] };
      const callbacks = await expectPromises({ ...story, inside: null });

      for (let at = 0; at < callbacks; at += 1) {
        for (const act of listActs(open)) {
          await expectPromises({ ...story, inside: { at, act } });
        }
      }
    }
  },
);
