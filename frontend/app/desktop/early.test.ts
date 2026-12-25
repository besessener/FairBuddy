import { expect, it } from "vitest";

import { expectField, keepKey, keysSoFar, takeKeys } from "./early";

it("keeps what is typed before the field is there", () => {
  expect(keepKey("n", 0)).toBe(false);
  expectField(1000);
  for (const key of ["4", "8", ".", "7", "Backspace", "6"]) {
    expect(keepKey(key, 1200)).toBe(true);
  }
  expect(keysSoFar()).toBe("48.6");
  expect(takeKeys()).toBe("48.6");
  expect(keysSoFar()).toBe("");
  expect(takeKeys()).toBe("");
  expect(keepKey("j", 1300)).toBe(false);
});

it("leaves named keys alone", () => {
  expectField(0);
  expect(keepKey("Escape", 1)).toBe(false);
  expect(keepKey("ArrowDown", 1)).toBe(false);
  expect(keepKey("😀", 1)).toBe(true);
  expect(takeKeys()).toBe("😀");
});

it("gives up after a while and forgets an earlier try", () => {
  expectField(0);
  expect(keepKey("a", 3000)).toBe(true);
  expect(keepKey("b", 3001)).toBe(false);
  expectField(5000);
  expect(keepKey("c", 5000)).toBe(true);
  expect(takeKeys()).toBe("c");
});
