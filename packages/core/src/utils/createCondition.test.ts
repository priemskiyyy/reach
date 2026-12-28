import { createCondition } from "src/utils/createCondition";
import { ValueStore } from "src/utils/internal/observable/ValueStore";
import {
  CONNECTED_CELLULAR,
  CONNECTED_WIFI,
  createReach,
} from "src/utils/Reach.fixture";
import { ReachError } from "src/utils/ReachError";
import { expect, test, vi } from "vitest";

test("T060 a custom condition follows every declared source", () => {
  const metered = new ValueStore<boolean | null>(null);
  const settings = new ValueStore({ allowAnyNetwork: false });
  const listener = vi.fn();

  const policy = createCondition({
    sources: { metered: metered.observable, settings: settings.observable },
    evaluate: ({ metered: isMetered, settings: { allowAnyNetwork } }) => {
      if (allowAnyNetwork) {
        return "met";
      }

      if (isMetered === null) {
        return {
          status: "unknown",
          reasons: [
            { code: "unsupported", field: "cost.metered", endpoint: null },
          ],
        };
      }

      return isMetered ? "unmet" : "met";
    },
  });

  policy.subscribe(listener);

  expect(policy.get()).toEqual({
    status: "unknown",
    reasons: [{ code: "unsupported", field: "cost.metered", endpoint: null }],
  });

  settings.update({ allowAnyNetwork: true });
  expect(policy.get().status).toBe("met");

  settings.update({ allowAnyNetwork: false });
  metered.update(true);
  expect(policy.get()).toEqual({ status: "unmet", reasons: [] });
  expect(listener).toHaveBeenCalledTimes(3);
});

test("T060 a value the evaluator closes over is not observed", () => {
  const trigger = new ValueStore(0);
  const listener = vi.fn();
  let closedOver = "unmet";

  const condition = createCondition({
    sources: { trigger: trigger.observable },
    evaluate: () => (closedOver === "met" ? "met" : "unmet"),
  });

  condition.subscribe(listener);
  closedOver = "met";

  expect(listener).not.toHaveBeenCalled();
  expect(condition.get().status).toBe("unmet");
});

test("T064 the network and an unrelated store update independently, each with its own notification", () => {
  const { reach, mock } = createReach({ initial: CONNECTED_WIFI });
  const settings = new ValueStore({ allowCellular: false });
  const seen: string[] = [];

  const uploads = createCondition({
    sources: { network: reach.state, settings: settings.observable },
    evaluate: ({ network, settings: { allowCellular } }) => {
      if (network.connection.type === "wifi") {
        return "met";
      }

      return allowCellular ? "met" : "unmet";
    },
  });

  uploads.subscribe(() => seen.push(uploads.get().status));

  reach.start();
  mock.emit(CONNECTED_CELLULAR);
  settings.update({ allowCellular: true });

  // Nothing makes the two stores change together: the reader sees the step between them.
  expect(seen).toEqual(["met", "unmet", "met"]);
});

test("T061 a throwing evaluator answers unknown and reports an evaluation error", () => {
  const failure = new Error("evaluator");
  const onError = vi.fn();
  const source = new ValueStore(1);

  const condition = createCondition({
    sources: { source: source.observable },
    evaluate: () => {
      throw failure;
    },
    onError,
  });

  expect(condition.get()).toEqual({
    status: "unknown",
    reasons: [{ code: "evaluation-error", field: null, endpoint: null }],
  });
  expect(onError).toHaveBeenCalledWith(
    expect.objectContaining({ code: "EVALUATION_ERROR", cause: failure }),
  );
  expect(onError.mock.calls[0]?.[0]).toBeInstanceOf(ReachError);
});

test("T061 a throwing source answers unknown, and a later valid read recovers", () => {
  const source = new ValueStore(1);
  let broken = true;

  const condition = createCondition({
    sources: {
      value: {
        get: () => {
          if (broken) {
            throw new Error("source");
          }

          return source.get();
        },
        subscribe: source.subscribe,
      },
    },
    evaluate: ({ value }) => (value > 0 ? "met" : "unmet"),
    onError: () => {},
  });

  expect(condition.get().status).toBe("unknown");

  broken = false;
  expect(condition.get().status).toBe("met");
});

test("custom reasons are copied and frozen, never kept by reference", () => {
  const source = new ValueStore(1);
  const reason = { code: "settings-loading", field: null, endpoint: null };

  const condition = createCondition({
    sources: { source: source.observable },
    evaluate: () => ({ status: "unknown", reasons: [reason] }),
  });

  const state = condition.get();

  reason.code = "changed";

  expect(state.reasons).toEqual([
    { code: "settings-loading", field: null, endpoint: null },
  ]);
  expect(Object.isFrozen(state)).toBe(true);
  expect(Object.isFrozen(state.reasons)).toBe(true);
});

test("a met evaluation carries no reasons", () => {
  const source = new ValueStore(1);

  const condition = createCondition({
    sources: { source: source.observable },
    evaluate: () => ({
      status: "met",
      reasons: [{ code: "settings-loaded", field: null, endpoint: null }],
    }),
  });

  expect(condition.get()).toEqual({ status: "met", reasons: [] });
});

test("an onError that throws never escapes a read", () => {
  const reported: unknown[] = [];

  vi.spyOn(globalThis, "queueMicrotask").mockImplementation((task) => {
    try {
      task();
    } catch (error) {
      reported.push(error);
    }
  });

  const failure = new Error("onError");
  const source = new ValueStore(1);

  const condition = createCondition({
    sources: { source: source.observable },
    evaluate: () => {
      throw new Error("evaluator");
    },
    onError: () => {
      throw failure;
    },
  });

  expect(condition.get().status).toBe("unknown");
  expect(reported).toEqual([failure]);
});

test("a failing evaluation is reported once until it recovers", () => {
  const onError = vi.fn();
  const source = new ValueStore(1);
  let broken = true;

  const condition = createCondition({
    sources: {
      value: {
        get: () => {
          if (broken) {
            throw new Error("source");
          }

          return source.get();
        },
        subscribe: source.subscribe,
      },
    },
    evaluate: ({ value }) => (value > 0 ? "met" : "unmet"),
    onError,
  });

  condition.get();
  condition.get();
  condition.get();

  expect(onError).toHaveBeenCalledTimes(1);

  broken = false;
  expect(condition.get().status).toBe("met");

  broken = true;
  condition.get();

  expect(onError).toHaveBeenCalledTimes(2);
});

test("an onError that repairs what broke the evaluation is no error, and a later failure is told as well", () => {
  const reported: unknown[] = [];

  vi.spyOn(globalThis, "queueMicrotask").mockImplementation((task) => {
    try {
      task();
    } catch (error) {
      reported.push(error);
    }
  });

  const limit = new ValueStore<number | null>(1);
  let isRepaired = false;

  const condition = createCondition({
    sources: { limit: limit.observable },
    evaluate: ({ limit: current }) => {
      if (current === null) {
        throw new Error("the settings are broken");
      }

      return current > 0 ? "met" : "unmet";
    },
    onError: () => {
      if (isRepaired) {
        return;
      }

      isRepaired = true;
      limit.update(0);
    },
  });

  const heard: string[] = [];

  condition.subscribe(() => heard.push(condition.get().status));
  limit.update(null);

  expect(heard).toEqual(["unmet"]);
  expect(reported).toEqual([]);

  limit.update(null);

  expect(heard).toEqual(["unmet", "unknown"]);
});

test("an onError reads the condition that failed, and a read answers what it repaired", () => {
  const limit = new ValueStore<number | null>(null);
  const seen: string[] = [];

  const condition = createCondition({
    sources: { limit: limit.observable },
    evaluate: ({ limit: current }) => {
      if (current === null) {
        throw new Error("the settings are broken");
      }

      return "met";
    },
    onError: () => {
      seen.push(condition.get().status);
      limit.update(1);
    },
  });

  expect(condition.get().status).toBe("met");
  expect(seen).toEqual(["unknown"]);
});
