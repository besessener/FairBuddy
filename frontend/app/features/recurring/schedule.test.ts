import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiClient, Group, Rule, Split } from "../../lib/client";
import { setClock } from "../../lib/clock";
import {
  bringBack,
  canComeBack,
  repaired,
  sortRules,
  updateOf,
} from "./schedule";

beforeEach(() => setClock(() => Date.UTC(2026, 5, 15, 12)));
afterEach(() => setClock(null));

const rule = (change: Partial<Rule> = {}, title = "Rent"): Rule => ({
  id: "r",
  version: 3,
  every: "month",
  start: "2026-01-24",
  end: null,
  next: "2026-06-24",
  status: "active",
  reason: null,
  template: {
    title,
    note: "",
    amount: 900,
    category: "home",
    payers: { a: 900 },
    split: { mode: "equal", members: ["a", "b"] },
  },
  ...change,
});
const splitBy = (split: Split) => ({
  ...rule(),
  template: { ...rule().template, split },
});
const group = (...archived: string[]) =>
  ({
    members: ["a", "b", "c"].map((id) => ({
      id,
      archived: archived.includes(id),
    })),
  }) as Group;

it("sorts running rules by date, then paused, then ended ones", () => {
  const rules = [
    rule({ status: "ended", next: null }, "Old"),
    rule({ status: "paused", next: "2026-01-01" }, "Paused"),
    rule({ next: "2026-07-01" }, "Late"),
    rule({ next: "2026-06-20" }, "Water"),
    rule({ next: "2026-06-20" }, "Internet"),
    rule({ status: "ended", next: null }, "Gym"),
  ];
  expect(sortRules(rules).map(({ template }) => template.title)).toEqual([
    "Internet",
    "Water",
    "Late",
    "Paused",
    "Gym",
    "Old",
  ]);
});

it("sends everything a change needs", () => {
  const { template } = rule();
  expect(updateOf(rule(), { end: "2026-12-31" })).toEqual({
    version: 3,
    every: "month",
    start: "2026-01-24",
    end: "2026-12-31",
    status: "active",
    template,
  });
  expect(updateOf(rule({ status: "paused" }), {}).status).toBe("paused");
  expect(updateOf(rule({ status: "ended" }), {}).status).toBe("active");
});

describe("repaired", () => {
  it("lets one person pay all of it and keeps the split", () => {
    const old = rule();
    expect(repaired(old, group("a"), "b")).toEqual({
      ...old.template,
      payers: { b: 900 },
    });
  });

  it.each<[string, Split, string[]]>([
    ["equal", { mode: "equal", members: ["a", "b"] }, ["c"]],
    ["shares", { mode: "shares", values: { a: 1, b: 2 } }, ["c"]],
    ["no weight left", { mode: "shares", values: { a: 1, b: 0 } }, ["b", "c"]],
  ])(
    "shares among all when nobody of a split is left: %s",
    (_, split, left) => {
      const gone = ["a", "b", "c"].filter((id) => !left.includes(id));
      expect(repaired(splitBy(split), group(...gone), "c").split).toEqual({
        mode: "equal",
        members: left,
      });
    },
  );

  it("keeps weights of those who are there", () => {
    const split: Split = { mode: "shares", values: { a: 1, b: 2 } };
    expect(repaired(splitBy(split), group("a"), "b").split).toBe(split);
  });
});

it("can only bring a rule back while its people are there", () => {
  expect(canComeBack(rule(), group())).toBe(true);
  expect(canComeBack(rule(), group("c"))).toBe(true);
  expect(canComeBack(rule(), group("b"))).toBe(false);
  expect(canComeBack(rule(), { ...group(), members: [] })).toBe(false);
});

describe("bringBack", () => {
  const client = (status: Rule["status"]) => ({
    createRule: vi.fn(() =>
      Promise.resolve({ rule: rule({ version: 1, status }) }),
    ),
    updateRule: vi.fn(),
  });
  const run = (fake: ReturnType<typeof client>, old: Rule) =>
    bringBack(fake as unknown as ApiClient, "g", old);

  it("goes on at the next date", async () => {
    const fake = client("active");
    await run(fake, rule());
    const { id, every, start, end, template } = rule();
    expect(fake.createRule).toHaveBeenCalledWith("g", {
      id,
      every,
      start,
      end,
      from: "2026-06-24",
      template,
    });
    expect(fake.updateRule).not.toHaveBeenCalled();
  });

  it("pauses again what was paused, before anything is due", async () => {
    const fake = client("active");
    await run(fake, rule({ status: "paused", next: "2026-06-01" }));
    expect(fake.createRule).toHaveBeenCalledWith(
      "g",
      expect.objectContaining({ from: "2026-06-17" }),
    );
    expect(fake.updateRule).toHaveBeenCalledWith(
      "g",
      "r",
      expect.objectContaining({ version: 1, status: "paused" }),
    );
  });

  it("leaves an ended rule ended", async () => {
    const fake = client("ended");
    await run(fake, rule({ status: "ended", next: null }));
    await run(fake, rule({ status: "paused" }));
    expect(fake.createRule).toHaveBeenCalledWith(
      "g",
      expect.objectContaining({ from: "2026-06-17" }),
    );
    expect(fake.updateRule).not.toHaveBeenCalled();
  });
});
