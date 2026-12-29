import { Reach } from "@priemskiyyy/reach";
import type { Activity, ObservableValue, ReachClock } from "@priemskiyyy/reach";
import { browser } from "@priemskiyyy/reach-browser";
import type { Note, Outbox } from "src/notes";

type SyncOptions = {
  page: Window;
  clock: ReachClock;
  ping: (options: { signal: AbortSignal }) => Promise<{ ready: boolean }>;
  upload: (note: Note) => Promise<unknown>;
  outbox: Outbox;
};

const PAUSE_AFTER_FAILURE = 25_000;

export const createSync = ({
  page,
  clock,
  ping,
  upload,
  outbox,
}: SyncOptions) => {
  const activity: ObservableValue<Activity> = {
    get: () => ({
      phase:
        page.document.visibilityState === "visible"
          ? "foreground"
          : "background",
    }),
    subscribe: (listener) => {
      page.document.addEventListener("visibilitychange", listener);

      return () =>
        page.document.removeEventListener("visibilitychange", listener);
    },
  };

  const network = new Reach({
    adapter: browser({ target: page }),
    activity,
    clock,
    endpoints: {
      server: {
        staleAfter: 60_000,
        timeout: 5_000,
        monitoring: {
          on: ["start", "network-change", "foreground"],
          interval: 20_000,
        },
        check: async ({ signal }) => {
          try {
            const { ready } = await ping({ signal });

            return { verdict: ready ? "pass" : "fail", response: "received" };
          } catch {
            return { verdict: "fail", response: "unknown" };
          }
        },
      },
    },
  });

  const server = network.endpoint("server");
  const offline = network.condition({ connection: "disconnected" });
  const sending = new Set<string>();
  const pauses = new Map<string, () => void>();
  let isStopped = false;

  const retryLater = (note: Note) => {
    if (isStopped) {
      return;
    }

    pauses.set(
      note.id,
      clock.setTimer(() => {
        pauses.delete(note.id);
        sendAll();
      }, PAUSE_AFTER_FAILURE),
    );
  };

  const send = (note: Note) => {
    sending.add(note.id);

    upload(note).then(
      () => {
        sending.delete(note.id);
        outbox.remove(note.id);
      },
      () => {
        sending.delete(note.id);
        retryLater(note);
      },
    );
  };

  const sendAll = () => {
    if (isStopped || server.available.get().status !== "met") {
      return;
    }

    for (const note of outbox.list()) {
      if (sending.has(note.id) || pauses.has(note.id)) {
        continue;
      }

      send(note);
    }
  };

  const cleanups = [
    server.available.subscribe(sendAll),
    outbox.subscribe(sendAll),
    server.monitor(),
  ];

  network.start();

  return {
    readBanner: () => {
      if (offline.get().status === "met") {
        return "You are offline";
      }

      if (server.available.get().status === "unmet") {
        return "Our server does not answer";
      }

      return null;
    },
    stop: () => {
      isStopped = true;

      for (const cleanup of [...cleanups, ...pauses.values()]) {
        cleanup();
      }

      network.dispose();
    },
  };
};
