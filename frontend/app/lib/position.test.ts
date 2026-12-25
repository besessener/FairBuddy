import { expect, it } from "vitest";

import { menuPosition } from "./position";

const menu = { width: 200, height: 100 };
const view = { width: 390, height: 844 };
const at = (top: number, right: number) => ({ top, bottom: top + 44, right });

it.each([
  ["below, flush right", at(100, 300), { top: 148, left: 100 }],
  ["just fits below", at(688, 300), { top: 736, left: 100 }],
  ["above when it does not", at(689, 300), { top: 585, left: 100 }],
  ["not past the left edge", at(100, 150), { top: 148, left: 8 }],
  ["not past the right edge", at(100, 390), { top: 148, left: 182 }],
])("is %s", (_, button, position) => {
  expect(menuPosition(button, menu, view)).toEqual(position);
});

it("stays on a screen that is too low", () => {
  const low = { width: 390, height: 120 };
  expect(menuPosition(at(40, 300), menu, low)).toEqual({ top: 8, left: 100 });
});
