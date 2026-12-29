import { Pulse } from "@priemskiyyy/pulse";
import { createMockAdapter } from "@priemskiyyy/pulse/testing";
import { createMockEndpoint } from "src/mock/createMockEndpoint";
import { createMockNetwork } from "src/mock/createMockNetwork";
import { createTestClock } from "src/mock/createTestClock";
import { Reach } from "src/utils/Reach";
import { CONNECTED_WIFI } from "src/utils/Reach.fixture";
import { expect, onTestFinished, test } from "vitest";

const createPulseReach = () => {
  const lifecycle = createMockAdapter({
    initial: { phase: "foreground", interaction: "available" },
  });

  const pulse = new Pulse({ adapter: lifecycle.adapter });
  const mock = createMockNetwork({ initial: CONNECTED_WIFI });

  const probe = createMockEndpoint({
    staleAfter: 30_000,
    monitoring: { on: ["foreground"], interval: 5_000 },
  });

  const clock = createTestClock();

  const reach = new Reach({
    adapter: mock.adapter,
    clock,
    activity: pulse.state,
    endpoints: { api: probe.definition },
  });

  onTestFinished(() => {
    reach.dispose();
    pulse.dispose();
  });

  return { lifecycle, pulse, mock, probe, clock, reach };
};

test("the state of a Pulse is an activity source: its background pauses the checks, and its return reads the source and checks", () => {
  const { lifecycle, pulse, mock, probe, clock, reach } = createPulseReach();

  pulse.start();
  reach.start();
  reach.endpoint("api").monitor();
  lifecycle.emit({ phase: "background", interaction: "unavailable" });
  clock.advance(20_000);

  expect(probe.calls).toHaveLength(0);
  expect(mock.stats().refreshes).toBe(0);

  lifecycle.emit({ phase: "foreground", interaction: "available" });

  expect(probe.calls).toHaveLength(1);
  expect(mock.stats().refreshes).toBe(1);
});

test("a change of the interaction alone, such as a system dialog on iOS, is no return and ends no result", async () => {
  const { lifecycle, pulse, mock, probe, reach } = createPulseReach();
  const api = reach.endpoint("api");

  pulse.start();
  reach.start();

  const check = api.check();

  probe.pass();
  await check;
  lifecycle.emit({ phase: "foreground", interaction: "unavailable" });
  lifecycle.emit({ phase: "foreground", interaction: "available" });

  expect(mock.stats().refreshes).toBe(0);
  expect(api.state.get()).toMatchObject({
    status: "available",
    freshness: "fresh",
  });
});

test("a Pulse that has not started says nothing, so automatic checks wait until it does", () => {
  const { pulse, probe, clock, reach } = createPulseReach();

  reach.start();
  reach.endpoint("api").monitor();
  clock.advance(20_000);

  expect(probe.calls).toHaveLength(0);

  pulse.start();

  expect(probe.calls).toHaveLength(1);
});
