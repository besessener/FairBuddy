import { expect, it } from "vitest";

import { sortOf } from "./choices";

it("knows its orders", () => {
  expect(sortOf("-amount")).toBe("-amount");
  expect(sortOf("title")).toBe("-date");
  expect(sortOf(undefined)).toBe("-date");
});
