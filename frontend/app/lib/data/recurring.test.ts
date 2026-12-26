import * as fc from "fast-check";
import { describe, expect, it } from "vitest";

import type { Rule, RuleInput, RuleTemplate, Split } from "../client";
import { occurrence } from "../domain/schedule";
import { ADA, BEN, FakeServer, MIA } from "./fixtures.mjs";
import {
  dayAfter,
  entryOfTemplate,
  nextDue,
  sameRule,
  templateFor,
  validateRule,
  withoutGone,
} from "./recurring";

const template: RuleTemplate = {
  title: "Rent",
  note: "",
  category: "home",
  amount: 900,
  payers: { [ADA]: 900 },
  split: { mode: "equal", members: [ADA, BEN, MIA] },
};

describe("the next occurrence", () => {
  it.each([
    ["week", "2026-06-01", "2026-06-01", 0, "2026-06-01"],
    ["week", "2026-06-01", "2026-06-02", 1, "2026-06-08"],
    ["week", "2026-06-01", "2026-06-08", 1, "2026-06-08"],
    ["month", "2026-01-31", "2026-02-01", 1, "2026-02-28"],
    ["month", "2026-01-31", "2026-03-01", 2, "2026-03-31"],
    ["month", "2026-01-15", "2026-03-16", 3, "2026-04-15"],
    ["year", "2024-02-29", "2025-02-28", 1, "2025-02-28"],
    ["year", "2024-02-29", "2025-03-01", 2, "2026-02-28"],
    ["month", "2026-06-10", "2026-01-01", 0, "2026-06-10"],
  ] as const)(
    "every %s from %s, on or after %s",
    (every, start, day, n, due) => {
      expect(nextDue({ every, start, end: null }, day)).toEqual({
        number: n,
        day: due,
      });
    },
  );

  it("does not come after the end", () => {
    const rule = { every: "week", start: "2026-06-01" } as const;
    expect(nextDue({ ...rule, end: "2026-06-08" }, "2026-06-02")?.day).toBe(
      "2026-06-08",
    );
    expect(nextDue({ ...rule, end: "2026-06-07" }, "2026-06-02")).toBeNull();
  });

  it("is always the first one that is not earlier", async () => {
    const day = fc
      .integer({ min: 0, max: 5000 })
      .map((number) =>
        new Date(Date.UTC(2020, 0, 1 + number)).toISOString().slice(0, 10),
      );
    const every = fc.constantFrom("week", "month", "year");
    await fc.assert(
      fc.property(day, day, every, (start, notBefore, interval) => {
        const due = nextDue({ start, every: interval, end: null }, notBefore)!;
        expect(due.day).toBe(occurrence(start, interval, due.number));
        expect(due.day >= notBefore).toBe(true);
        if (due.number > 0) {
          const before = occurrence(start, interval, due.number - 1);
          expect(before < notBefore).toBe(true);
        }
      }),
    );
  });
});

it("knows the day after", () => {
  expect(dayAfter("2026-12-31")).toBe("2027-01-01");
});

it("makes an expense in the main currency", () => {
  expect(entryOfTemplate(template, "EUR", "2026-06-01")).toEqual({
    ...template,
    kind: "expense",
    date: "2026-06-01",
    currency: "EUR",
    rate: null,
    baseAmount: 900,
    method: null,
  });
});

describe("a template without people who left", () => {
  const withSplit = (split: Split) =>
    templateFor({ ...template, split }, [ADA, BEN]);

  it("stays the same when all are there", () => {
    expect(templateFor(template, [ADA, BEN, MIA])).toEqual(template);
  });

  it("splits among the others", () => {
    const splits: [Split, Split][] = [
      [
        { mode: "equal", members: [ADA, BEN, MIA] },
        { mode: "equal", members: [ADA, BEN] },
      ],
      [
        { mode: "shares", values: { [ADA]: 1, [BEN]: 2, [MIA]: 3 } },
        { mode: "shares", values: { [ADA]: 1, [BEN]: 2 } },
      ],
      [
        { mode: "exact", values: { [ADA]: 300, [BEN]: 300, [MIA]: 300 } },
        { mode: "exact", values: { [ADA]: 450, [BEN]: 450 } },
      ],
      [
        { mode: "percent", values: { [ADA]: 1000, [BEN]: 3000, [MIA]: 6000 } },
        { mode: "percent", values: { [ADA]: 2500, [BEN]: 7500 } },
      ],
      [
        {
          mode: "items",
          members: [ADA, BEN, MIA],
          items: [
            { name: "Fish", price: 400, units: { [BEN]: 1, [MIA]: 1 } },
            { name: "Soup", price: 500, units: { [MIA]: 1 } },
          ],
        },
        {
          mode: "items",
          members: [ADA, BEN],
          items: [
            { name: "Fish", price: 400, units: { [BEN]: 1 } },
            { name: "Soup", price: 500, units: {} },
          ],
        },
      ],
    ];
    for (const [before, after] of splits) {
      expect(withSplit(before)).toEqual({ ...template, split: after });
    }
  });

  it("divides what is paid among the payers who are left", () => {
    const payers = { [ADA]: 300, [BEN]: 300, [MIA]: 300 };
    expect(templateFor({ ...template, payers }, [ADA, BEN])).toMatchObject({
      payers: { [ADA]: 450, [BEN]: 450 },
    });
  });

  it("does not exist without a payer or without anybody", () => {
    expect(templateFor(template, [BEN, MIA])).toBe("payer_left");
    expect(withSplit({ mode: "equal", members: [MIA] })).toBe("nobody_left");
    expect(withSplit({ mode: "shares", values: { [MIA]: 1, [BEN]: 0 } })).toBe(
      "nobody_left",
    );
  });
});

describe("what is wrong with a rule", async () => {
  const group = await new FakeServer().fill();
  const rule: RuleInput = {
    id: "01JGRENT000000000000000000",
    every: "month",
    start: "2026-06-01",
    end: null,
    template,
  };
  const wrong = (change: Partial<RuleInput>) =>
    validateRule({ ...rule, ...change }, group, null, "2026-06-15");

  it("is nothing when all is well", () => {
    expect(wrong({})).toEqual([]);
    expect(wrong({ end: "2026-06-01", from: "2026-06-15" })).toEqual([]);
    expect(wrong({ from: "2025-06-14" })).toEqual([]);
  });

  it("names each date", () => {
    expect(wrong({ start: "2026-02-30", end: "x", from: "y" })).toEqual([
      { path: "start", code: "format" },
      { path: "end", code: "format" },
      { path: "from", code: "format" },
    ]);
    expect(wrong({ end: "2026-05-31" })).toEqual([
      { path: "end", code: "range" },
    ]);
    const tooOld = [{ path: "from", code: "range" }];
    expect(wrong({ start: "2025-06-13" })).toEqual(tooOld);
    expect(wrong({ from: "2025-06-13" })).toEqual(tooOld);
  });

  it("names the fields of the template", () => {
    const errors = wrong({ template: { ...template, amount: 800 } });
    expect(errors.length).toBeGreaterThan(0);
    for (const { path } of errors) expect(path).toMatch(/^template\./);
  });
});

describe("people who are no longer in the group", () => {
  it("are left out, and those who are only archived stay", () => {
    expect(withoutGone(template, [ADA, BEN, MIA])).toBe(template);
    expect(withoutGone(template, [ADA, BEN])).toEqual({
      ...template,
      split: { mode: "equal", members: [ADA, BEN] },
    });
  });

  it("leave nothing when nobody pays or takes part", () => {
    expect(withoutGone(template, [BEN, MIA])).toBeNull();
    const split: Split = { mode: "exact", values: { [BEN]: 900 } };
    expect(withoutGone({ ...template, split }, [ADA])).toBeNull();
  });
});

it("tells whether two rules say the same, whatever they have created", () => {
  const rule = {
    ...{ id: "R", version: 1, every: "month", start: "2026-06-01", end: null },
    ...{ status: "active", next: "2026-07-01", template },
  } as Rule;
  const same = (change: Partial<Rule>) =>
    sameRule(rule, { ...rule, ...change });
  const other = { version: 4, next: null, status: "ended" } as const;
  expect(same({ ...other, template: { ...template } })).toBe(true);
  expect(same({ status: "paused" })).toBe(false);
  expect(same({ every: "week" })).toBe(false);
  expect(same({ start: "2026-06-02" })).toBe(false);
  expect(same({ end: "2027-06-01" })).toBe(false);
  expect(same({ template: { ...template, amount: 901 } })).toBe(false);
});
