import * as api from "src/index";
import { expect, test } from "vitest";

test("the entry exports exactly the factory", () => {
  expect(Object.keys(api)).toEqual(["expoNetwork"]);
});
