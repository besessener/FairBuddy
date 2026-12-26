import { describe, expect, it } from "vitest";

import type { Split } from "../client";
import {
  asDefault,
  changesRule,
  copyOf,
  defaultSplit,
  type Draft,
  draftOf,
  forOtherGroup,
  goesOn,
  hasContent,
  hasTooManyItems,
  isChanged,
  itemsRest,
  itemsSum,
  newDraft,
  newItem,
  nextDraft,
  parsePart,
  participants,
  peopleOf,
  percentText,
  resolve as resolveOn,
  resultFor,
  type SplitDraft,
  spreadRest,
  tapItem,
  toggled,
  withMode,
  withPart,
  withReceipt,
  withUnits,
} from "./draft";
import {
  ADA,
  BEN,
  draft,
  entry,
  group,
  left,
  member,
  MIA,
  TODAY,
} from "./fixtures.mjs";

const resolve = (of: Draft, inside = group()) => resolveOn(of, inside, TODAY);
const split = (change: Partial<SplitDraft>): SplitDraft => ({
  ...draft().split,
  ...change,
});
const total = (values: Record<string, number>) =>
  Object.values(values).reduce((sum, value) => sum + value, 0);

describe("people", () => {
  it("are the active ones, and those a stored entry names", () => {
    const names = (stored: Draft["stored"]) =>
      peopleOf({ stored }, left()).map(({ id }) => id);
    expect(names(null)).toEqual([ADA, MIA]);
    expect(names(entry())).toEqual([ADA, BEN, MIA]);
    expect(
      names(entry({ split: { mode: "equal", members: [ADA, MIA] } })),
    ).toEqual([ADA, MIA]);
  });
});

describe("a new draft", () => {
  it("is mine, today, for everybody", () => {
    expect(newDraft(group(), TODAY)).toEqual({
      id: expect.stringMatching(/^[0-9A-Z]{26}$/),
      ruleId: expect.stringMatching(/^[0-9A-Z]{26}$/),
      stored: null,
      kind: "expense",
      amount: "",
      currency: "EUR",
      rate: { by: "none" },
      title: "",
      category: "other",
      categoryChosen: false,
      note: "",
      date: TODAY,
      payers: { by: "one", member: ADA },
      split: {
        mode: "equal",
        members: [ADA, BEN, MIA],
        shares: {},
        amounts: {},
        percents: {},
        items: [],
      },
      splitChosen: false,
      repeat: null,
      photo: null,
      remember: false,
    });
    expect(newDraft(left(), TODAY).split.members).toEqual([ADA, MIA]);
    expect(newDraft(group(), TODAY, "CZK").currency).toBe("CZK");
  });

  it("starts with the split of the group", () => {
    const percent = group({
      defaultSplit: { mode: "percent", values: { [ADA]: 3350, [BEN]: 6650 } },
    });
    expect(defaultSplit(percent, ",")).toMatchObject({
      mode: "percent",
      members: [ADA, BEN],
      percents: { [ADA]: "33,5", [BEN]: "66,5", [MIA]: "0" },
    });
    const shares = group({
      defaultSplit: { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } },
    });
    expect(defaultSplit(shares).shares).toEqual({
      [ADA]: 2,
      [BEN]: 1,
      [MIA]: 0,
    });
  });

  it("writes percent as short as possible", () => {
    expect(
      [3333, 5000, 1250, 10_000, 5].map((n) => percentText(n, ".")),
    ).toEqual(["33.33", "50", "12.5", "100", "0.05"]);
    expect(percentText(1250, ",")).toBe("12,5");
  });
});

describe("a stored entry", () => {
  const splits: Split[] = [
    { mode: "equal", members: [ADA, MIA] },
    { mode: "shares", values: { [ADA]: 2, [MIA]: 1 } },
    { mode: "exact", values: { [ADA]: 1000, [BEN]: 2000 } },
    { mode: "percent", values: { [ADA]: 2500, [BEN]: 7500 } },
    {
      mode: "items",
      members: [ADA, BEN],
      items: [{ name: "Fish", price: 2500, units: { [BEN]: 2 } }],
    },
  ];
  it.each(splits)("with $mode comes back unchanged", (each) => {
    const stored = entry({ split: each, note: "Tip", imageId: "i" });
    const now = draftOf(stored, group(), ",");
    const resolved = resolve(now);
    expect(resolved.problems).toEqual([]);
    expect(resolved.input).toMatchObject({ split: each, note: "Tip" });
    expect(isChanged(now, resolved)).toBe(false);
    expect(now).toMatchObject({
      id: "e1",
      amount: "30,00",
      photo: { kind: "stored", imageId: "i" },
      categoryChosen: true,
      splitChosen: true,
      remember: false,
    });
  });

  it("keeps several payers, a rate and what the bank charged", () => {
    const foreign = entry({
      currency: "CZK",
      rate: "0.04",
      baseAmount: 120,
      payers: { [ADA]: 1000, [BEN]: 2000 },
    });
    const now = draftOf(foreign, group());
    expect(now.rate).toEqual({
      by: "service",
      rate: "0.04",
      date: "2026-06-10",
    });
    expect(now.payers).toEqual({
      by: "many",
      amounts: { [ADA]: "10.00", [BEN]: "20.00" },
    });
    expect(resolve(now).input).toMatchObject({ baseAmount: 120, rate: "0.04" });
    const charged = draftOf({ ...foreign, rate: null }, group(), ",");
    expect(charged.rate).toEqual({ by: "hand", base: "1,20" });
    expect(resolve(charged).input).toMatchObject({
      baseAmount: 120,
      rate: null,
    });
  });

  it("can take the content of an older version", () => {
    const old = entry({ title: "Lunch", amount: 1000, kind: "refund" });
    expect(draftOf(entry(), group(), ".", old)).toMatchObject({
      title: "Lunch",
      amount: "10.00",
      kind: "refund",
      stored: { title: "Dinner" },
    });
    expect(draftOf(entry({ category: null }), group()).category).toBe("other");
  });
});

describe("a copy", () => {
  it("is new, today and without the photo", () => {
    const copy = copyOf(entry({ imageId: "i" }), group(), TODAY);
    expect(copy).toMatchObject({
      stored: null,
      date: TODAY,
      photo: null,
      amount: "30.00",
      title: "Dinner",
      payers: { by: "one", member: ADA },
    });
    expect(copy.id).not.toBe("e1");
    const foreign = entry({ currency: "CZK", rate: "0.05" });
    expect(copyOf(foreign, group(), TODAY).rate).toEqual({ by: "none" });
  });

  it("leaves out whoever has left", () => {
    const paidByBen = entry({ payers: { [BEN]: 3000 } });
    expect(copyOf(paidByBen, left(), TODAY)).toMatchObject({
      payers: { by: "one", member: ADA },
      split: { members: [ADA, MIA] },
    });
    const many = entry({ payers: { [BEN]: 1000, [ADA]: 2000 } });
    expect(copyOf(many, left(), TODAY).payers).toEqual({
      by: "one",
      member: ADA,
    });
    expect(copyOf(many, group(), TODAY).payers.by).toBe("many");
    const exact = entry({
      split: { mode: "exact", values: { [ADA]: 1000, [BEN]: 2000 } },
    });
    expect(copyOf(exact, left(), TODAY).split.amounts).toEqual({
      [ADA]: "10.00",
      [MIA]: "0",
    });
    const items = entry({
      split: {
        mode: "items",
        members: [BEN],
        items: [{ name: "Fish", price: 3000, units: { [BEN]: 1, [MIA]: 1 } }],
      },
    });
    const { split: rows } = copyOf(items, left(), TODAY);
    expect(rows.members).toEqual([ADA, MIA]);
    expect(rows.items[0]!.units).toEqual({ [MIA]: 1 });
  });
});

describe("the next expense", () => {
  it("keeps day, payer, currency, rate, category and split", () => {
    const rate = { by: "service", rate: "0.04", date: TODAY } as const;
    const next = nextDraft(
      draft({
        ...{ amount: "12", title: "Taxi", date: "2026-06-01", note: "x" },
        ...{ currency: "CZK", rate, category: "transport" },
        ...{ categoryChosen: true, payers: { by: "one", member: BEN } },
        ...{ splitChosen: true, split: split({ members: [ADA] }) },
      }),
      group(),
    );
    expect(next).toMatchObject({
      ...{ amount: "", title: "", note: "", date: "2026-06-01" },
      ...{ currency: "CZK", rate, category: "transport", categoryChosen: true },
      ...{ payers: { by: "one", member: BEN }, splitChosen: true },
    });
    expect(next.split.members).toEqual([ADA]);
  });

  it("forgets what fits one amount only", () => {
    const next = nextDraft(
      draft({
        rate: { by: "hand", base: "3" },
        payers: { by: "many", amounts: { [BEN]: "3" } },
        split: split({ mode: "exact", amounts: { [ADA]: "1", [MIA]: "0" } }),
      }),
      group(),
    );
    expect(next.rate).toEqual({ by: "none" });
    expect(next.payers).toEqual({ by: "one", member: ADA });
    expect(next.split).toMatchObject({ mode: "equal", members: [ADA, BEN] });
    const items = draft({
      split: split({ mode: "items", items: [newItem("a")] }),
    });
    expect(nextDraft(items, group()).split.mode).toBe("equal");
  });
});

describe("what is typed", () => {
  it("reads parts, 0 included", () => {
    expect(
      ["0", " 0,00 ", ".0", "12.50", "1+2"].map((text) =>
        parsePart(text, "EUR"),
      ),
    ).toEqual([0, 0, 0, 1250, 300]);
    expect(["", "abc", "."].map((text) => parsePart(text, "EUR"))).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("divides equally and gives the odd cent to somebody", () => {
    const resolved = resolve(draft({ amount: "10" }));
    expect(resolved).toMatchObject({
      amount: 1000,
      baseAmount: 1000,
      calculated: false,
      left: 0,
      payers: { [ADA]: 1000 },
      payersLeft: 0,
      problems: [],
    });
    expect(Object.values(resolved.shares).sort()).toEqual([333, 333, 334]);
    expect(resolved.extra).toHaveLength(1);
    expect(resolved.shares[resolved.extra[0]!]).toBe(334);
    expect(resolve(draft({ amount: "4+5" }))).toMatchObject({
      amount: 900,
      calculated: true,
    });
  });

  it("asks for the amount first, and not for a rate without one", () => {
    const problems = (change: Partial<Draft>) =>
      resolve(draft(change)).problems;
    expect(problems({ currency: "CZK" })).toEqual([
      { field: "amount", code: "required" },
    ]);
    expect(problems({ amount: "1.2.3.4" })).toEqual([
      { field: "amount", code: "format" },
    ]);
    expect(problems({ amount: "99999999999999" })).toEqual([
      { field: "amount", code: "range" },
    ]);
    expect(problems({ amount: "5", currency: "CZK" })[0]!.field).toBe("rate");
    expect(resolve(draft({}))).toMatchObject({
      input: null,
      amount: null,
      baseAmount: null,
      shares: {},
      extra: [],
    });
  });

  it("names every wrong field once, in the order of the screen", () => {
    const { problems, input } = resolve(
      draft({
        ...{ amount: "5", title: "x".repeat(300), note: "x".repeat(3000) },
        ...{ date: "1970-01-01", split: split({ members: [] }) },
        payers: { by: "many", amounts: { [ADA]: "??" } },
      }),
    );
    expect(problems.map(({ field }) => field)).toEqual([
      "title",
      "payers",
      "date",
      "note",
    ]);
    const nobody = draft({ amount: "5", split: split({ members: [] }) });
    expect(resolve(nobody).problems.map(({ field }) => field)).toEqual([
      "split",
    ]);
    const unshared = split({ mode: "items", members: [] });
    expect(resolve(draft({ amount: "5", split: unshared })).problems).toEqual([
      { field: "split", code: "required" },
    ]);
    expect(problems[1]).toEqual({ field: "payers", code: "format" });
    expect(input).toBeNull();
  });

  it("converts with the rate of the service, or takes what the bank charged", () => {
    const foreign = { amount: "500", currency: "CZK" } as const;
    const service = resolve(
      draft({ ...foreign, rate: { by: "service", rate: "0.04", date: TODAY } }),
    );
    expect(service.input).toMatchObject({ baseAmount: 2000, rate: "0.04" });
    const hand = resolve(
      draft({ ...foreign, rate: { by: "hand", base: "20.50" } }),
    );
    expect(hand.input).toMatchObject({ baseAmount: 2050, rate: null });
    expect(total(hand.shares)).toBe(2050);
    const open = resolve(
      draft({ ...foreign, rate: { by: "hand", base: "0" } }),
    );
    expect(open.baseAmount).toBeNull();
    // A rate that is left over does not matter in the group's own currency.
    const own = draft({
      amount: "5",
      rate: { by: "service", rate: "2", date: TODAY },
    });
    expect(resolve(own).input).toMatchObject({ baseAmount: 500, rate: null });
  });

  it("trims title and note", () => {
    expect(
      resolve(draft({ amount: "5", title: " Taxi ", note: " a " })).input,
    ).toMatchObject({ title: "Taxi", note: "a", method: null });
  });
});

describe("rows of a split", () => {
  const exact = (amounts: Record<string, string>, amount = "30") =>
    resolve(draft({ amount, split: split({ mode: "exact", amounts }) }));
  it("fills the rows nobody has typed", () => {
    expect(exact({ [ADA]: "10" })).toMatchObject({
      parts: { [ADA]: 1000, [BEN]: 1000, [MIA]: 1000 },
      left: 0,
      problems: [],
    });
    expect(exact({ [ADA]: "30" }).input!.split).toEqual({
      mode: "exact",
      values: { [ADA]: 3000 },
    });
  });

  it("says how much is missing or too much", () => {
    const all = (last: string) =>
      exact({ [ADA]: "10", [BEN]: "10", [MIA]: last });
    expect(all("5")).toMatchObject({ left: 500, shares: {}, input: null });
    expect(all("5").problems).toEqual([{ field: "split", code: "exact_sum" }]);
    expect(all("12").left).toBe(-200);
    expect(all("x")).toMatchObject({ left: 1000 });
    expect(all("x").problems[0]).toEqual({ field: "split", code: "format" });
    expect(
      resolve(
        draft({ split: split({ mode: "exact", amounts: { [ADA]: "5" } }) }),
      ).left,
    ).toBe(0);
  });

  it("counts percent in basis points", () => {
    const percents = { [ADA]: "33.33", [BEN]: "50" };
    const resolved = resolve(
      draft({ amount: "100", split: split({ mode: "percent", percents }) }),
    );
    expect(resolved.parts).toEqual({ [ADA]: 3333, [BEN]: 5000, [MIA]: 1667 });
    expect(resolved.shares).toEqual(resolved.parts);
    const over = split({
      mode: "percent",
      percents: { [ADA]: "80", [BEN]: "50" },
    });
    expect(resolve(draft({ amount: "100", split: over })).left).toBe(-3000);
  });

  it("ignores rows of people who cannot be named", () => {
    const shares = split({
      mode: "shares",
      shares: { [ADA]: 2, [BEN]: 1, [MIA]: 0 },
    });
    expect(
      resolve(draft({ amount: "9", split: shares }), left()).input,
    ).toMatchObject({ split: { mode: "shares", values: { [ADA]: 2 } } });
    expect(resolve(draft({ amount: "9", split: shares })).shares).toEqual({
      [ADA]: 600,
      [BEN]: 300,
    });
  });

  it("adds up items and shares the tip in proportion", () => {
    const items = [
      { ...newItem(" Fish ", "20"), units: { [ADA]: 1 } },
      { ...newItem("Rice", "10"), units: { [BEN]: 1 } },
      newItem(" ", ""),
    ];
    const rows = split({ mode: "items", items });
    const alone = resolve(draft({ split: rows }));
    expect(alone).toMatchObject({ amount: 3000, problems: [] });
    expect(alone.input!.split).toMatchObject({
      items: [{ name: "Fish", price: 2000 }, { name: "Rice" }],
    });
    const tipped = draft({ amount: "33", split: rows });
    expect(resolve(tipped).shares).toMatchObject({
      [ADA]: 2200,
      [BEN]: 1100,
    });
    expect(itemsSum(tipped)).toBe(3000);
    expect(itemsRest(tipped, 3300)).toBe(300);
    expect(itemsRest(tipped, null)).toBe(0);
    const open = draft({
      split: split({ mode: "items", items: [newItem("Fish", "")] }),
    });
    expect(resolve({ ...open, amount: "5" }).problems[0]).toEqual({
      field: "split",
      code: "format",
    });
  });
});

describe("several payers", () => {
  const paid = (
    amounts: Record<string, string>,
    rest?: string,
    amount = "30",
  ) => resolve(draft({ amount, payers: { by: "many", amounts, rest } }));
  it("lets the one who paid alone before pay what is left", () => {
    expect(paid({ [BEN]: "10" }, ADA)).toMatchObject({
      payers: { [ADA]: 2000, [BEN]: 1000 },
      payersLeft: 0,
      problems: [],
    });
    expect(paid({ [BEN]: "30" }, ADA).payers).toEqual({ [BEN]: 3000 });
    expect(paid({ [BEN]: "10", [ADA]: "5" }, ADA).payers[MIA]).toBe(1500);
  });

  it("says what is open or too much", () => {
    expect(paid({ [BEN]: "10" })).toMatchObject({
      payers: { [BEN]: 1000 },
      payersLeft: 2000,
      problems: [{ field: "payers", code: "payer_sum" }],
    });
    expect(paid({ [BEN]: "40" }, ADA)).toMatchObject({
      payers: { [BEN]: 4000 },
      payersLeft: -1000,
    });
    expect(paid({ [BEN]: "10" }, undefined, "").payersLeft).toBe(0);
  });
});

it("says what an expense does to me", () => {
  const { input } = resolve(draft({ amount: "30" }));
  expect(resultFor(ADA, "d", input!)).toEqual({ effect: 2000, share: 1000 });
  expect(resultFor(BEN, "d", input!)).toEqual({ effect: -1000, share: 1000 });
  expect(resultFor("x", "d", input!)).toEqual({ effect: 0, share: 0 });
});

describe("another way to split", () => {
  const base = draft({ amount: "40" });
  const percent = {
    ...base,
    split: split({
      mode: "percent",
      percents: { [ADA]: "50", [BEN]: "25", [MIA]: "25" },
    }),
  };
  it("leaves the rows alone while everybody has the same", () => {
    expect(withMode(base, "equal", group())).toBe(base);
    expect(withMode(base, "exact", group()).split).toMatchObject({
      mode: "exact",
      amounts: {},
    });
    expect(withMode(base, "shares", group()).split.shares).toEqual({
      [ADA]: 1,
      [BEN]: 1,
      [MIA]: 1,
    });
    const two = { ...base, split: split({ members: [ADA, MIA] }) };
    expect(withMode(two, "percent", group()).split.percents).toEqual({
      [BEN]: "0",
    });
    expect(withMode(two, "shares", group()).split.shares[BEN]).toBe(0);
  });

  it("carries the parts over and leaves one row open", () => {
    expect(withMode(percent, "exact", group(), ",").split.amounts).toEqual({
      [ADA]: "20,00",
      [BEN]: "10,00",
    });
    expect(withMode(percent, "shares", group()).split.shares).toEqual({
      [ADA]: 2,
      [BEN]: 1,
      [MIA]: 1,
    });
    const shares = split({ mode: "shares", shares: { [ADA]: 3, [BEN]: 1 } });
    const back = withMode({ ...base, split: shares }, "percent", group());
    expect(back.split.percents).toEqual({ [ADA]: "75", [MIA]: "0" });
    expect(withMode(percent, "equal", group()).split.members).toEqual([
      ADA,
      BEN,
      MIA,
    ]);
  });

  it("does not carry over what does not add up or has no small ratio", () => {
    const over = split({
      mode: "percent",
      percents: { [ADA]: "90", [BEN]: "25", [MIA]: "25" },
    });
    expect(
      withMode({ ...base, split: over }, "exact", group()).split.amounts,
    ).toEqual({});
    const odd = split({
      mode: "percent",
      percents: { [ADA]: "50.01", [BEN]: "24.99", [MIA]: "25" },
    });
    expect(
      withMode({ ...base, split: odd }, "shares", group()).split.shares,
    ).toEqual({ [ADA]: 1, [BEN]: 1, [MIA]: 1 });
  });

  it("keeps open rows open between amounts and percent", () => {
    // The odd cent makes the rows differ, though nobody has typed.
    const untouched = withMode({ ...base, amount: "40.01" }, "exact", group());
    expect(withMode(untouched, "percent", group()).split.percents).toEqual({});
    const few = withMode({ ...base, amount: "0.05" }, "exact", group());
    expect(withMode(few, "shares", group()).split.shares).toEqual({
      ...{ [ADA]: 1, [BEN]: 1, [MIA]: 1 },
    });
    const typed = {
      ...base,
      split: split({ mode: "percent", percents: { [BEN]: "40" } }),
    };
    const exact = withMode(typed, "exact", group());
    expect(exact.split.amounts).toEqual({ [BEN]: "16.00" });
    expect(withMode(exact, "percent", group()).split.percents).toEqual({
      [BEN]: "40",
    });
    const out = toggled(typed, MIA, group());
    expect(withMode(out, "exact", group()).split.amounts).toEqual({
      [BEN]: "16.00",
      [MIA]: "0",
    });
  });

  it("keeps it when one person has everything", () => {
    const steak = { ...newItem("Steak", "30"), units: { [BEN]: 1 } };
    const one = draft({
      amount: "30",
      split: split({ mode: "items", items: [steak] }),
    });
    for (const mode of ["exact", "percent", "shares"] as const) {
      const { shares } = resolve(withMode(one, mode, group()));
      expect(shares[BEN]).toBe(3000);
    }
    const typed = { mode: "exact", amounts: { [BEN]: "30" } } as const;
    const all = withMode({ ...one, split: split(typed) }, "percent", group());
    expect(resolve(all).shares[BEN]).toBe(3000);
  });

  it("gives the odd cent of items to the same person as before", () => {
    const items = [
      newItem("Wine", "10"),
      { ...newItem("Fish", "10"), units: { [ADA]: 1, [BEN]: 1, [MIA]: 1 } },
      { ...newItem("Rice", "0.01"), units: { [ADA]: 1 } },
    ];
    for (const id of ["a", "b", "c", "d", "e", "f"]) {
      const start = draft({ id, split: split({ mode: "items", items }) });
      const exact = withMode({ ...start, amount: "20.01" }, "exact", group());
      expect(resolve(exact).shares).toEqual(resolve(start).shares);
    }
  });

  it("starts items with an empty line and keeps the lines there are", () => {
    const items = withMode(base, "items", group());
    expect(items.split.items).toEqual([expect.objectContaining({ price: "" })]);
    const some = {
      ...items,
      split: {
        ...items.split,
        items: [
          { ...newItem("a", "30"), units: { [ADA]: 1 } },
          newItem("b", "10"),
        ],
      },
    };
    const shares = withMode({ ...some, amount: "" }, "exact", group());
    expect(shares.split.items).toHaveLength(2);
    expect(Object.keys(shares.split.amounts)).toEqual([ADA, BEN]);
    expect(withMode(shares, "items", group()).split.items).toHaveLength(2);
  });
});

describe("a tap on a person", () => {
  const inside = (of: Draft) => participants(of, group());
  it.each(["equal", "shares", "exact", "percent", "items"] as const)(
    "takes them out of %s and in again",
    (mode) => {
      const start = withMode(draft({ amount: "30" }), mode, group());
      const without = toggled(start, BEN, group());
      expect(inside(without)).toEqual([ADA, MIA]);
      expect(resolve(without).shares[BEN]).toBeUndefined();
      expect(inside(toggled(without, BEN, group()))).toEqual([ADA, BEN, MIA]);
    },
  );

  it("takes their units off the items", () => {
    const item = { ...newItem("a", "5"), units: { [BEN]: 1, [ADA]: 1 } };
    const rows = split({ mode: "items", items: [item] });
    const without = toggled(draft({ split: rows }), BEN, group());
    expect(without.split.items[0]!.units).toEqual({ [ADA]: 1 });
    expect(toggled(without, BEN, group()).split.items[0]!.units).toEqual({
      [ADA]: 1,
    });
  });
});

describe("rows", () => {
  it("are released when they are empty", () => {
    expect(withPart({ [ADA]: "1" }, BEN, "2")).toEqual({
      [ADA]: "1",
      [BEN]: "2",
    });
    expect(withPart({ [ADA]: "1" }, ADA, "")).toEqual({});
  });

  it("get what is left, in equal parts", () => {
    const amounts = { [ADA]: "10", [BEN]: "5", [MIA]: "0" };
    const open = draft({
      amount: "20",
      split: split({ mode: "exact", amounts }),
    });
    expect(spreadRest(open, group(), ",").split.amounts).toEqual({
      [ADA]: "12,50",
      [BEN]: "7,50",
      [MIA]: "0,00",
    });
    const percents = { [ADA]: "40", [BEN]: "40", [MIA]: "0" };
    const half = draft({
      amount: "20",
      split: split({ mode: "percent", percents }),
    });
    expect(spreadRest(half, group()).split.percents).toEqual({
      [ADA]: "50",
      [BEN]: "50",
      [MIA]: "0",
    });
    const whole = draft({
      amount: "15",
      split: split({ mode: "exact", amounts }),
    });
    expect(spreadRest(whole, group())).toBe(whole);
    const none = { [ADA]: "0", [BEN]: "0", [MIA]: "0" };
    const nobody = draft({
      amount: "15",
      split: split({ mode: "exact", amounts: none }),
    });
    expect(spreadRest(nobody, group())).toBe(nobody);
  });
});

describe("a split as the default", () => {
  const offer = (rows: Partial<SplitDraft>, of = group()) => {
    const next = draft({ amount: "30", split: split(rows) });
    return asDefault(next, resolve(next, of), of);
  };
  it("is offered when it is another one and fits every amount", () => {
    expect(offer({})).toBeNull();
    expect(offer({ members: [ADA] })).toBeNull();
    expect(offer({ mode: "exact", amounts: { [ADA]: "10" } })).toBeNull();
    expect(offer({ mode: "shares", shares: { [ADA]: 2, [BEN]: 1 } })).toEqual({
      mode: "shares",
      values: { [ADA]: 2, [BEN]: 1, [MIA]: 0 },
    });
    expect(offer({ mode: "shares" })).toBeNull();
    expect(offer({ mode: "percent", percents: { [ADA]: "50" } })).toEqual({
      mode: "percent",
      values: { [ADA]: 5000, [BEN]: 2500, [MIA]: 2500 },
    });
    expect(
      offer({
        mode: "percent",
        percents: { [ADA]: "50", [BEN]: "1", [MIA]: "1" },
      }),
    ).toBeNull();
  });

  it("is not offered twice", () => {
    const has = group({
      defaultSplit: { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } },
    });
    const shares = { [ADA]: 2, [BEN]: 1 };
    expect(offer({ mode: "shares", shares }, has)).toBeNull();
    expect(
      offer({ mode: "shares", shares: { ...shares, [MIA]: 1 } }, has),
    ).not.toBeNull();
    expect(offer({}, has)).toEqual({ mode: "equal" });
  });
});

describe("items", () => {
  it("count units", () => {
    const item = newItem("Wine", "18");
    expect(withUnits(item, ADA, 2).units).toEqual({ [ADA]: 2 });
    expect(withUnits(withUnits(item, ADA, 2), ADA, 0).units).toEqual({});
  });

  it("belong to whoever is picked, until they are shared", () => {
    const one = tapItem(newItem("Wine"), ADA)!;
    expect(one.units).toEqual({ [ADA]: 1 });
    expect(tapItem(one, ADA)!.units).toEqual({});
    const two = tapItem(one, BEN)!;
    expect(two.units).toEqual({ [ADA]: 1, [BEN]: 1 });
    expect(tapItem(two, ADA)).toBeNull();
  });

  it("come from a pasted receipt", () => {
    const items = [
      { name: "Fish", price: "12,50" },
      { name: "Rice", price: "3" },
    ];
    const start = withMode(draft(), "items", group());
    const pasted = withReceipt(start, { items, total: 1700 }, ",");
    expect(pasted.amount).toBe("17,00");
    expect(pasted.split.items.map(({ name, price }) => [name, price])).toEqual([
      ["Fish", "12,50"],
      ["Rice", "3,00"],
    ]);
    const more = withReceipt({ ...pasted, amount: "20" }, { items, total: 1 });
    expect(more.amount).toBe("20");
    expect(more.split.items).toHaveLength(4);
    expect(withReceipt(start, { items, total: null }).amount).toBe("");
  });
});

describe("the text of a receipt", () => {
  const pasting = (receipt: string | undefined) =>
    draft({
      amount: "10",
      split: split({ mode: "items", items: [newItem("a", "10")], receipt }),
    });
  it("is not saved, and not lost, before it has become items", () => {
    const [problem] = resolve(pasting("Fish 5.00")).problems;
    expect(problem).toEqual({ field: "split", code: "format" });
    expect(resolve(pasting(" ")).problems).toEqual([]);
    expect(resolve(pasting(undefined)).problems).toEqual([]);
    const only = (receipt: string) =>
      draft({ split: split({ mode: "items", receipt }) });
    expect(hasContent(only("Fish 5.00"))).toBe(true);
    expect(hasContent(only(""))).toBe(false);
  });

  it("is gone when its items are there", () => {
    const items = [{ name: "Fish", price: "5" }];
    const next = withReceipt(pasting("Fish 5"), { items, total: null });
    expect(next.split.receipt).toBeUndefined();
    expect(next.split.items).toHaveLength(2);
  });
});

it("knows when there are too many items for the total", () => {
  const items = (price: string, mode: "items" | "equal" = "items") =>
    draft({ split: split({ mode, items: [newItem("a", price)] }) });
  expect(hasTooManyItems(items("13.00"), 1000)).toBe(false);
  expect(hasTooManyItems(items("13.01"), 1000)).toBe(true);
  expect(hasTooManyItems(items("1.00"), 1000)).toBe(false);
  expect(hasTooManyItems(items("13.01"), null)).toBe(false);
  expect(hasTooManyItems(items("13.01", "equal"), 1000)).toBe(false);
});

describe("keeping a draft", () => {
  it("only when there is something in it", () => {
    expect(hasContent(draft({ title: " ", currency: "CZK" }))).toBe(false);
    const some: Partial<Draft>[] = [
      { amount: "1" },
      { title: "a" },
      { note: "a" },
      { photo: { kind: "local", blobId: "b" } },
      { split: split({ items: [newItem("a")] }) },
      { split: split({ items: [newItem("", "1")] }) },
    ];
    for (const change of some) expect(hasContent(draft(change))).toBe(true);
    expect(hasContent(draft({ split: split({ items: [newItem()] }) }))).toBe(
      false,
    );
    expect(isChanged(draft(), resolve(draft()))).toBe(false);
  });

  it("knows whether an entry was changed", () => {
    const start = draftOf(entry(), group());
    const changed = (change: Partial<Draft>) =>
      isChanged({ ...start, ...change }, resolve({ ...start, ...change }));
    expect(changed({})).toBe(false);
    expect(changed({ title: "Dinner " })).toBe(false);
    expect(changed({ title: "Lunch" })).toBe(true);
    expect(changed({ amount: "" })).toBe(true);
    expect(changed({ remember: true })).toBe(true);
    expect(changed({ repeat: { every: "week", end: null } })).toBe(true);
    expect(changed({ photo: { kind: "local", blobId: "b" } })).toBe(true);
    const pictured = draftOf(entry({ imageId: "i" }), group());
    expect(isChanged({ ...pictured, photo: null }, resolve(pictured))).toBe(
      true,
    );
  });

  it("asks about the rule for everything but note and date", () => {
    const changes = (change: Partial<Draft>, ruleId: string | null = "r") => {
      const next = { ...draftOf(entry({ ruleId }), group()), ...change };
      return changesRule(next, resolve(next));
    };
    expect(changes({ title: "Rent" })).toBe(true);
    expect(changes({ note: "a", date: "2026-06-11" })).toBe(false);
    expect(changes({ title: "Rent" }, null)).toBe(false);
    expect(changes({ title: "Rent", amount: "" })).toBe(false);
    expect(changesRule(draft(), resolve(draft({ amount: "1" })))).toBe(false);
  });

  it("goes on by itself for ten minutes after a reload", () => {
    const kept = { draft: draft(), closed: false, at: 1000 };
    expect(goesOn(kept, 1000 + 599_999)).toBe(true);
    expect(goesOn(kept, 1000 + 600_000)).toBe(false);
    expect(goesOn({ ...kept, closed: true }, 1000)).toBe(false);
  });

  it("takes everything but the people to another group", () => {
    const from = draft({ amount: "5", title: "Taxi", currency: "CZK" });
    expect(forOtherGroup(from, group())).toEqual({
      amount: "5",
      title: "Taxi",
      category: "other",
      categoryChosen: false,
      kind: "expense",
      note: "",
      date: TODAY,
      photo: null,
      currency: "CZK",
    });
    expect(forOtherGroup(draft(), group())).not.toHaveProperty("currency");
  });
});

it("knows amounts without decimals", () => {
  const yen = group({ currency: "JPY", members: [member(ADA), member(BEN)] });
  const start = draft({ amount: "1000", currency: "JPY" }, yen);
  expect(resolve(start, yen).shares).toEqual({ [ADA]: 500, [BEN]: 500 });
  const stored = entry({ amount: 1000, currency: "JPY" });
  expect(draftOf(stored, yen).amount).toBe("1000");
});
