import { expect, it } from "vitest";

import { createKeymap, type KeyPlace } from "./keymap";

const place: KeyPlace = { field: false, ledger: false, keys: true, at: 0 };
const press = (name: string, change: Partial<KeyPlace> = {}) =>
  createKeymap()(name, { ...place, ...change });

it.each([
  ["mod+k", "palette"],
  ["mod+enter", "save"],
  ["mod+shift+enter", "saveNew"],
  ["escape", "close"],
])("knows %s everywhere", (name, command) => {
  expect(press(name)).toBe(command);
  expect(press(name, { field: true, keys: false })).toBe(command);
});

it.each([
  ["n", "new"],
  ["s", "settle"],
  ["/", "search"],
  ["j", "next"],
  ["k", "previous"],
  ["x", "select"],
  ["shift+x", "range"],
  ["e", "edit"],
  ["d", "duplicate"],
  ["b", "sidebar"],
  ["?", "help"],
])(
  "knows the single key %s, unless switched off or typing",
  (name, command) => {
    expect(press(name)).toBe(command);
    expect(press(name, { keys: false })).toBeNull();
    expect(press(name, { field: true })).toBeNull();
  },
);

it.each(["delete", "backspace"])("%s deletes, but not in a field", (name) => {
  expect(press(name)).toBe("delete");
  expect(press(name, { keys: false })).toBe("delete");
  expect(press(name, { field: true })).toBeNull();
});

it("leaves the arrows to scrolling outside the ledger", () => {
  expect(press("arrowdown")).toBeNull();
  expect(press("arrowdown", { ledger: true })).toBe("next");
  expect(press("arrowup", { ledger: true, keys: false })).toBe("previous");
  expect(press("arrowup", { ledger: true, field: true })).toBeNull();
});

it.each([
  ["h", "home"],
  ["a", "activity"],
  ["f", "friends"],
  ["1", "group1"],
  ["9", "group9"],
])("goes places with G and %s", (name, command) => {
  const keymap = createKeymap();
  expect(keymap("g", place)).toBeNull();
  expect(keymap(name, { ...place, at: 1500 })).toBe(command);
  // Only once.
  expect(keymap(name, { ...place, at: 1500 })).toBeNull();
});

it("forgets the G", () => {
  const late = createKeymap();
  late("g", place);
  expect(late("a", { ...place, at: 1501 })).toBeNull();

  const typed = createKeymap();
  typed("g", place);
  expect(typed("a", { ...place, field: true })).toBeNull();
  expect(typed("a", place)).toBeNull();

  const switchedOff = createKeymap();
  switchedOff("g", { ...place, keys: false });
  expect(switchedOff("a", place)).toBeNull();
});

it("keeps the other keys after a G", () => {
  const keymap = createKeymap();
  keymap("g", place);
  expect(keymap("n", place)).toBe("new");
  keymap("g", place);
  expect(keymap("0", place)).toBeNull();
  keymap("g", place);
  expect(keymap("g", place)).toBeNull();
  expect(keymap("h", place)).toBe("home");
});

it("does not know the rest", () => {
  expect(press("q")).toBeNull();
  expect(press("mod+c")).toBeNull();
});
