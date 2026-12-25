import { expect, it } from "vitest";

import { foldName } from "./text";

it("takes names that differ only in case or outer spaces as the same", () => {
  expect(foldName(" Zoë B ")).toBe("zoë b");
  expect(foldName("Zoe")).not.toBe(foldName("Zoë"));
});
