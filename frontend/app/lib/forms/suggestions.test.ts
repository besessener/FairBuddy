import { expect, it } from "vitest";

import type { Entry } from "../client";
import { categoryOf } from "./categoryWords";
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
import {
  guessCategory,
  type Suggestion,
  suggestions,
  withSuggestion,
} from "./suggestions";

const starters: Suggestion[] = [
  { title: "Groceries", category: "groceries", split: null },
  { title: "Taxi", category: "transport", split: null },
];
const find = (
  entries: Entry[],
  title = "",
  kind: "expense" | "refund" = "expense",
  of = group(),
) => suggestions(entries, of, { kind, title }, TODAY, starters);
const titles = (...found: Parameters<typeof find>) =>
  find(...found).map(({ title }) => title);

it("offers what is used most, then what was latest, then the starters", () => {
  const entries = [
    entry({ title: "Beer", date: "2026-06-14" }),
    entry({ title: "Taxi", date: "2026-06-10" }),
    entry({ title: "TAXI ", date: "2026-06-12" }),
    entry({ title: "Museum", date: "2026-06-13" }),
    // Long ago: known, but it does not count.
    entry({ title: "Hotel", date: "2025-01-02" }),
    entry({ title: "Hotel", date: "2025-01-01" }),
    entry({ title: "", date: "2026-06-13" }),
    entry({ title: "Deposit", kind: "refund" }),
    entry({ title: "Payment", kind: "payment" }),
  ];
  expect(titles(entries)).toEqual([
    "TAXI ",
    "Beer",
    "Museum",
    "Hotel",
    "Groceries",
  ]);
  expect(titles(entries, "", "refund")).toEqual(["Deposit"]);
  expect(titles([])).toEqual(["Groceries", "Taxi"]);
});

it("counts the last 90 days, the first of them included", () => {
  const entries = [
    entry({ title: "New", date: "2026-06-15" }),
    entry({ title: "Edge", date: "2026-03-17" }),
    entry({ title: "Edge", date: "2026-03-17" }),
    entry({ title: "Old", date: "2026-03-16" }),
    entry({ title: "Old", date: "2026-03-16" }),
  ];
  expect(titles(entries).slice(0, 3)).toEqual(["Edge", "New", "Old"]);
});

it("narrows down while somebody types, without case and accents", () => {
  const entries = [entry({ title: "Café Rosa" }), entry({ title: "Taxi" })];
  expect(titles(entries, "cafe")).toEqual(["Café Rosa"]);
  expect(titles(entries, "CAFÉ ROSA")).toEqual([]);
  expect(titles(entries, "ROS")).toEqual(["Café Rosa"]);
  expect(
    titles(
      ["a1", "a2", "a3", "a4", "a5", "a6"].map((title) => entry({ title })),
      "a",
    ),
  ).toHaveLength(5);
});

it("brings the split along if it still fits", () => {
  const splitOf = (change: Partial<Entry>, of = group()) =>
    find([entry(change)], "", "expense", of)[0]!.split;
  const pair = { mode: "equal", members: [ADA, MIA] } as const;
  expect(splitOf({ id: "z", split: { ...pair, members: [ADA, MIA] } })).toEqual(
    pair,
  );
  // Everybody new is in.
  const later = group({
    members: [member(ADA), member(BEN), member(MIA), member("zoe")],
  });
  expect(
    splitOf(
      { id: "x", split: { mode: "equal", members: [ADA, BEN, "zoe"] } },
      later,
    ),
  ).toEqual({ mode: "equal", members: [ADA, BEN, "zoe"] });
  expect(
    splitOf({ id: "x", split: { mode: "equal", members: [ADA] } }, later),
  ).toEqual({
    mode: "equal",
    members: [ADA, "zoe"],
  });
  expect(splitOf({ id: "z" }, left())).toBeNull();
  const shares = { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } } as const;
  expect(splitOf({ split: shares })).toEqual(shares);
  expect(splitOf({ split: shares }, left())).toBeNull();
  expect(
    splitOf({ split: { mode: "exact", values: { [ADA]: 3000 } } }),
  ).toBeNull();
  expect(
    splitOf({ split: { mode: "items", members: [ADA], items: [] } }),
  ).toBeNull();
});

it("fills title, category and split", () => {
  const suggestion: Suggestion = {
    title: "Taxi",
    category: "transport",
    split: { mode: "percent", values: { [ADA]: 2550, [BEN]: 7450 } },
  };
  const next = withSuggestion(draft(), suggestion, group(), ",");
  expect(next).toMatchObject({
    title: "Taxi",
    category: "transport",
    categoryChosen: true,
    split: { mode: "percent", percents: { [ADA]: "25,5", [MIA]: "0" } },
  });
  const chosen = draft({ splitChosen: true });
  expect(withSuggestion(chosen, suggestion, group(), ",").split).toBe(
    chosen.split,
  );
  const plain = withSuggestion(
    next,
    { ...suggestion, split: null },
    group(),
    ",",
  );
  expect(plain.split).toMatchObject({
    mode: "equal",
    members: [ADA, BEN, MIA],
  });
});

it("guesses a category from this group first, then from the words", () => {
  const entries = [
    entry({ title: "Rosa", category: null }),
    entry({ title: "Rosa", category: "gifts" }),
    entry({ title: "", category: "home" }),
  ];
  expect(guessCategory(" rosa", entries)).toBe("gifts");
  expect(guessCategory("Pizza Rosa", entries)).toBe("food");
  expect(guessCategory("", entries)).toBe("other");
  expect(guessCategory("Xyz", entries)).toBe("other");
});

it.each([
  ["Dinner at the harbour", "food"],
  ["Frühstück Bäckerei", "food"],
  ["Tee", "food"],
  ["Lebensmittel", "groceries"],
  ["Zugticket", "transport"],
  ["Bus", "transport"],
  ["Ferienwohnung", "lodging"],
  ["Kinokarten", null],
  ["Kino", "activities"],
  ["Supermarkt-Parkhaus", "groceries"],
  ["Miete Juni", "home"],
  ["Apotheke", "health"],
  ["Geburtstagsgeschenk", "gifts"],
  ["Schuhe", "shopping"],
  ["Business", null],
  ["", null],
])("%s is %s", (title, category) => {
  expect(categoryOf(title)).toBe(category);
});
