import { createTestClock } from "@priemskiyyy/reach/mock";
import { expect, test } from "vitest";
import { createSync } from "../src/createSync";
import { createOutbox } from "../src/notes";
import type { Note } from "../src/notes";
import { createPage } from "./createPage";

const settle = async () => {
  for (let turn = 0; turn < 100; turn += 1) {
    await Promise.resolve();
  }
};

type Server = "works" | "is not ready" | "refuses" | "hangs";

const create = (server: Server = "works", { isOnline = true } = {}) => {
  const host = createPage();
  const clock = createTestClock({ now: 1_000 });
  const outbox = createOutbox();
  const state = { server, uploads: "work" };
  const pings: AbortSignal[] = [];
  const sent: string[] = [];

  host.page.navigator.onLine = isOnline;

  const sync = createSync({
    // The parts of a window that somebody can need here.
    page: Reflect.get({ page: host.page }, "page"),
    clock,
    outbox,
    ping: ({ signal }: { signal: AbortSignal }) => {
      pings.push(signal);

      if (state.server === "hangs") {
        return new Promise<{ ready: boolean }>((_, reject) => {
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        });
      }

      if (state.server === "refuses") {
        return Promise.reject(new Error("nobody answers"));
      }

      return Promise.resolve({ ready: state.server === "works" });
    },
    upload: (note: Note) => {
      sent.push(note.id);

      return state.uploads === "work"
        ? Promise.resolve()
        : Promise.reject(new Error("the upload failed"));
    },
  });

  // In small steps, because an answer needs a turn of its own.
  const pass = async (milliseconds: number) => {
    for (let passed = 0; passed < milliseconds; passed += 250) {
      clock.advance(250);
      await settle();
    }
  };

  return { ...host, ...sync, clock, outbox, state, pings, sent, pass };
};

test("a note is sent without anybody asking, once the server works", async () => {
  const { outbox, sent, pass } = create();

  outbox.write({ id: "milk", text: "Milk" });
  await pass(3_000);

  expect(sent).toEqual(["milk"]);
  expect(outbox.list()).toEqual([]);
});

test("a note that is written later is sent too", async () => {
  const { outbox, sent, pass } = create();

  await pass(3_000);
  outbox.write({ id: "eggs", text: "Eggs" });
  await pass(3_000);

  expect(sent).toEqual(["eggs"]);
});

test("nothing is sent while the server does not work", async () => {
  const { outbox, sent, pass } = create("is not ready");

  outbox.write({ id: "milk", text: "Milk" });
  await pass(120_000);

  expect(sent).toEqual([]);
  expect(outbox.list()).toHaveLength(1);
});

test("right after the page has opened there is no alarm", async () => {
  const { readBanner } = create("hangs");

  expect(readBanner()).toBeNull();
  await settle();
  expect(readBanner()).toBeNull();
});

test("a page that works has no banner", async () => {
  const { readBanner, pass } = create();

  await pass(3_000);

  expect(readBanner()).toBeNull();
  await pass(180_000);
  expect(readBanner()).toBeNull();
});

test("the banner says offline when the browser says so, and only then", async () => {
  const { readBanner, setOnline, pass } = create();

  await pass(3_000);
  setOnline(false);
  expect(readBanner()).toBe("You are offline");

  setOnline(true);
  await pass(3_000);
  expect(readBanner()).toBeNull();
});

test("a server that does not answer is not called offline", async () => {
  const { readBanner, pass } = create("refuses");

  await pass(3_000);

  expect(readBanner()).toBe("Our server does not answer");
});

test("a server that works again is noticed within a minute, and the note goes out", async () => {
  const { readBanner, outbox, sent, state, pass } = create("refuses");

  outbox.write({ id: "milk", text: "Milk" });
  await pass(90_000);
  state.server = "works";
  await pass(61_000);

  expect(readBanner()).toBeNull();
  expect(sent).toEqual(["milk"]);
});

test("a tab in the background asks nothing, and one that comes back asks soon", async () => {
  const { pings, setVisible, pass } = create();

  await pass(3_000);
  setVisible(false);
  await pass(1_000);

  const before = pings.length;

  await pass(300_000);
  expect(pings).toHaveLength(before);

  setVisible(true);
  await pass(2_000);
  expect(pings.length).toBeGreaterThan(before);
});

test("a server that hangs does not answer after five seconds, and its request is ended", async () => {
  const { readBanner, pings, pass } = create("hangs");

  await pass(5_500);

  expect(readBanner()).toBe("Our server does not answer");
  expect(pings[0]?.aborted).toBe(true);
});

test("a failed upload goes out later, with three tries in a minute at most", async () => {
  const { outbox, sent, state, pass } = create();

  state.uploads = "fail";
  outbox.write({ id: "milk", text: "Milk" });
  await pass(59_000);

  expect(sent.length).toBeGreaterThan(0);
  expect(sent.length).toBeLessThanOrEqual(3);
  expect(outbox.list()).toHaveLength(1);

  state.uploads = "work";
  await pass(120_000);
  expect(outbox.list()).toEqual([]);
});

test("after stop nothing is asked, sent or left behind", async () => {
  const { counts, clock, outbox, pings, sent, stop, pass } = create();

  await pass(3_000);
  stop();

  const before = pings.length;

  outbox.write({ id: "late", text: "Late" });
  await pass(120_000);

  expect(pings).toHaveLength(before);
  expect(sent).toEqual([]);
  expect(counts.listeners).toBe(0);
  expect(clock.pendingTimers()).toBe(0);
});
