import { expect, it } from "vitest";

import type { Group } from "./client";
import { groupForNewEntry, isOwner, newsOf, sortGroups } from "./groupList";

const group = (id: string, day: number, more: Partial<Group> = {}) =>
  ({
    id,
    lastActivityAt: `2026-06-${String(day).padStart(2, "0")}T00:00:00Z`,
    pinned: false,
    archived: false,
    ...more,
  }) as Group;
const ids = (groups: Group[]) => groups.map(({ id }) => id).join("");

const groups = [
  group("a", 1),
  group("b", 9),
  group("c", 2, { pinned: true }),
  group("d", 5, { archived: true }),
  group("e", 3, { pinned: true }),
];

it("puts pinned groups first and archived ones aside", () => {
  const { active, archived } = sortGroups(groups);
  expect(ids(active)).toBe("ecba");
  expect(ids(archived)).toBe("d");
  expect(ids(groups)).toBe("abcde");
});

it("starts a new expense in the last used group", () => {
  expect(groupForNewEntry(groups, "a")?.id).toBe("a");
});

it.each([null, "d", "x"])("else in the first one, not in %s", (last) => {
  expect(groupForNewEntry(groups, last)?.id).toBe("e");
  expect(groupForNewEntry([], last)).toBeNull();
});

it("knows whether the group is mine", () => {
  const members = [
    { id: "me", owner: false },
    { id: "mia", owner: true },
  ] as Group["members"];
  expect(isOwner({ me: "me", members })).toBe(false);
  expect(isOwner({ me: "mia", members })).toBe(true);
  expect(isOwner({ me: "me", members: [] })).toBe(false);
});

it("counts what is new in all groups but the archived and muted ones", () => {
  expect(newsOf({})).toBe(0);
  expect(
    newsOf({
      a: group("a", 1, { unread: 2 }),
      b: group("b", 1, { unread: 3, pinned: true }),
      c: group("c", 1, { unread: 5, archived: true }),
      d: group("d", 1, { unread: 7, muted: true }),
    }),
  ).toBe(5);
});
