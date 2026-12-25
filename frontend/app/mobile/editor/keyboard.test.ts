import { expect, it } from "vitest";

import { hiddenBelow, isTextField } from "./keyboard";

it("sees how much a keyboard covers", () => {
  const view = (height: number, scale = 1, offsetTop = 0) => ({
    height,
    scale,
    offsetTop,
  });
  expect(hiddenBelow(800, view(500))).toBe(300);
  expect(hiddenBelow(800, view(500.4, 1, 100))).toBe(200);
  expect(hiddenBelow(800, view(820))).toBe(0);
  expect(hiddenBelow(800, view(400, 2))).toBe(0);
  expect(hiddenBelow(800, null)).toBe(0);
});

it("knows what brings the keyboard", () => {
  class Input {
    constructor(readonly type: string) {}
  }
  class Area {}
  Object.assign(globalThis, {
    HTMLInputElement: Input,
    HTMLTextAreaElement: Area,
  });
  const is = (target: unknown) => isTextField(target as EventTarget);
  expect(is(new Area())).toBe(true);
  expect(is(new Input("text"))).toBe(true);
  expect(is(new Input("search"))).toBe(true);
  for (const type of ["radio", "checkbox", "file", "date"])
    expect(is(new Input(type))).toBe(false);
  expect(is({})).toBe(false);
});
