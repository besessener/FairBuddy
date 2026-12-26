import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { Activity, ActivityChange } from "../../lib/client";
import { setClock } from "../../lib/clock";
import {
  byDay,
  extended,
  folded,
  localDay,
  readBy,
  refreshed,
  restorable,
  unreadIds,
} from "./feed";

const NOW = Date.UTC(2026, 5, 15, 12);
beforeEach(() => setClock(() => NOW));
afterEach(() => setClock(null));

let count = 0;
const at = (minutesAgo: number) =>
  new Date(NOW - minutesAgo * 60_000).toISOString();
const act = (change: Partial<Activity> & { on?: string; by?: string }) => {
  const { on, by = "ben", ...rest } = change;
  return {
    id: `a${(count += 1)}`,
    at: at(0),
    groupId: "g",
    type: "entry.updated",
    actor: { id: by, name: by },
    entry: on ? { id: on } : null,
    changes: [],
    ...rest,
  } as unknown as Activity;
};
const amount = (from: number, to: number): ActivityChange => ({
  field: "amount",
  from,
  to,
});
const note: ActivityChange = { field: "note", from: null, to: null };
const page = (items: Activity[], next: string | null = null) => ({
  items,
  next,
});

describe("pages", () => {
  const [a, b, c, d] = [act({}), act({}), act({}), act({})];

  it("starts with the first page", () => {
    expect(refreshed(null, page([a], "x"))).toEqual(page([a], "x"));
  });
  it("puts what is new on top and keeps the older pages", () => {
    expect(refreshed(page([b, c, d], "old"), page([a, b], "x"))).toEqual(
      page([a, b, c, d], "old"),
    );
  });
  it("starts again when there could be a gap", () => {
    expect(refreshed(page([c, d], "old"), page([a, b], "x"))).toEqual(
      page([a, b], "x"),
    );
  });
  it("adds the next page below", () => {
    expect(extended(page([a], "x"), page([b], "y"))).toEqual(page([a, b], "y"));
  });
});

describe("folded", () => {
  it("takes a photo as part of the entry it came with", () => {
    const made = (minutes: number, by = "ben") =>
      act({ on: "e", by, type: "entry.created", at: at(minutes) });
    const photo = act({ on: "e", type: "entry.image", at: at(1) });
    const [soon, late, other] = [made(6), made(7), made(2, "mia")];
    expect(folded([photo, soon])).toEqual([soon]);
    expect(folded([photo, late])).toEqual([photo, late]);
    expect(folded([photo, other])).toEqual([photo, other]);
  });

  it("shows quick edits of one entry by one person once, from first to last", () => {
    const items = [
      act({ on: "e", at: at(0), changes: [amount(48, 50), note] }),
      act({ on: "e", at: at(4), changes: [amount(40, 48)] }),
      act({
        on: "e",
        at: at(9),
        changes: [{ field: "title", from: "Diner", to: "Dinner" }],
      }),
    ];
    const [only, ...rest] = folded(items);
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ id: items[0]!.id, at: at(0) });
    expect(only!.changes).toEqual(
      expect.arrayContaining([
        amount(40, 50),
        note,
        { field: "title", from: "Diner", to: "Dinner" },
      ]),
    );
    expect(only!.changes).toHaveLength(3);
  });

  it("says nothing about a value that is what it was", () => {
    const [only] = folded([
      act({ on: "e", changes: [amount(48, 40), note] }),
      act({ on: "e", changes: [amount(40, 48)] }),
    ]);
    expect(only!.changes).toEqual([note]);
  });

  it.each([
    ["later than five minutes", act({ on: "e", at: at(5.1) })],
    ["another person", act({ on: "e", by: "mia" })],
    ["another entry", act({ on: "f" })],
    ["another kind of record", act({ on: "e", type: "entry.created" })],
  ])("keeps apart: %s", (_, older) => {
    const newer = act({ on: "e" });
    expect(folded([newer, older])).toEqual([newer, older]);
  });

  it("does not look past something else that happened to the entry", () => {
    const items = [
      act({ on: "e" }),
      act({ on: "e", type: "entry.restored" }),
      act({ on: "e" }),
    ];
    expect(folded(items)).toEqual(items);
  });

  it("looks past other entries, and leaves records without one alone", () => {
    const [a, other, group, b] = [
      act({ on: "e" }),
      act({ on: "f", type: "entry.created" }),
      act({ type: "group.updated" }),
      act({ on: "e" }),
    ];
    expect(folded([a, other, group, group, b])).toEqual([
      a,
      other,
      group,
      group,
    ]);
  });
});

it("groups by the days of this device", () => {
  const late = new Date(2026, 5, 14, 23, 59).toISOString();
  const early = new Date(2026, 5, 15, 0, 1).toISOString();
  expect(localDay(late)).toBe("2026-06-14");
  const [a, b, c] = [act({ at: early }), act({ at: late }), act({ at: late })];
  expect(byDay([a, b, c])).toEqual([
    { day: "2026-06-15", items: [a] },
    { day: "2026-06-14", items: [b, c] },
  ]);
});

describe("unread", () => {
  const mine = act({ by: "me" });
  const [a, b, c] = [act({}), act({ actor: null }), act({})];
  const other = act({ groupId: "h" });
  const groups = {
    g: { me: "me", unread: 2 },
    h: { me: "me", unread: 0 },
    i: { me: "me", unread: 3 },
  };

  it("marks the newest records of others, as many as the group counts", () => {
    expect(unreadIds([mine, a, other, b, c], groups)).toEqual([a.id, b.id]);
  });
  it("knows nothing about groups that are gone", () => {
    expect(unreadIds([act({ groupId: "x" })], groups)).toEqual([]);
  });
  it("counts a group as read once all its news were in the list", () => {
    expect(readBy([mine, a, b], groups, false)).toEqual(["g"]);
    expect(readBy([mine, a, other], groups, false)).toEqual([]);
  });
  it("counts all groups with news as read when only older pages are missing", () => {
    expect(readBy([mine, a], groups, true)).toEqual(["g", "i"]);
  });
});

it("offers to take back a deletion that is still the last word", () => {
  const deleted = (on: string, minutes = 0) =>
    act({ on, type: "entry.deleted", at: at(minutes) });
  const DAY = 24 * 60;
  const fine = deleted("a");
  const items = [
    fine,
    act({ on: "a" }),
    act({ on: "b", type: "entry.restored" }),
    deleted("b"),
    deleted("c", 30 * DAY),
    act({ type: "group.updated" }),
  ];
  const almost = deleted("d", 30 * DAY - 1);
  expect([...restorable([...items, almost])]).toEqual([fine.id, almost.id]);
});
