import { createOutbox } from "src/notes";
import { expect, test } from "vitest";

test("an outbox keeps a note until it is removed", () => {
  const outbox = createOutbox();

  outbox.write({ id: "1", text: "Milk" });
  expect(outbox.list()).toHaveLength(1);

  outbox.remove("1");
  expect(outbox.list()).toEqual([]);
});
