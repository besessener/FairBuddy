import { describe, expect, it } from "vitest";

import type { Category, Group, Member } from "../client";
import {
  completions,
  parseQuickAdd,
  plainName,
  type QuickAdd,
} from "./quickAdd";

const member = (id: string, name: string, archived = false) =>
  ({ id, name, archived }) as Member;
const members = [
  member("a", "Ada"),
  member("m", "Mia"),
  member("t", "Tom"),
  member("n", "Anna Léna"),
  member("z", "Tomas"),
  member("g", "Greta", true),
];
const names = {
  food: ["Food and drink", "Essen und Trinken", "food"],
  groceries: ["Groceries", "Einkauf"],
  gifts: ["Gifts", "Geschenke"],
} as unknown as Record<Category, string[]>;
const categoryNames = new Proxy(names, {
  get: (all, key: Category) => all[key] ?? [key],
});

function read(line: string, currency = "EUR"): QuickAdd | null {
  const group = { me: "a", members, currency } as Pick<
    Group,
    "currency" | "me" | "members"
  >;
  return parseQuickAdd(line, {
    group,
    today: "2026-06-15",
    self: ["me", "ich"],
    categoryNames,
  });
}

describe("the whole line", () => {
  it("reads title, amount, payer and category in any order", () => {
    const wanted = {
      title: "Pizza at Luigi",
      amount: "24,50",
      minor: 2450,
      currency: "EUR",
      date: null,
      payer: "m",
      category: "food",
      clear: true,
    };
    expect(read("pizza at Luigi 24,50 @mia #food")).toEqual(wanted);
    expect(read("  #food  pizza @Mia 24,50 at Luigi ")).toEqual(wanted);
  });

  it("needs nothing but an amount", () => {
    expect(read("12")).toEqual({
      title: "",
      amount: "12",
      minor: 1200,
      currency: "EUR",
      date: null,
      payer: null,
      category: null,
      clear: true,
    });
  });

  it.each(["", "   ", "pizza", "@mia #food", "7up", "500gms", "2026-12-24"])(
    "adds nothing for %j",
    (line) => expect(read(line)).toBeNull(),
  );
});

describe("amount", () => {
  it.each([
    ["1.234,56", 123456],
    ["1,234.56", 123456],
    ["1'234.50", 123450],
    ["12.50+3×4", 2450],
    ["2*7,20", 1440],
    ["0.99", 99],
  ])("reads %s", (text, minor) => {
    expect(read(`x ${text}`)).toMatchObject({ amount: text, minor });
  });

  it.each([
    ["bus 42 3,20", "Bus 42", 320],
    ["3 beers 13.5", "3 beers", 1350],
    ["42 bus 3 €", "42 bus", 300],
    ["€3 bus 42", "Bus 42", 300],
  ])("tells the price from other numbers in %j", (line, title, minor) => {
    expect(read(line)).toMatchObject({ title, minor, clear: true });
  });

  it.each(["2 pizza 24", "3 teas 2,50 3,50", "2 pizza 1.200"])(
    "leaves %j to a person",
    (line) =>
      expect(read(line)).toMatchObject({
        title: line,
        amount: "",
        minor: null,
        clear: false,
      }),
  );

  it("is unclear when it is nothing or no number", () => {
    expect(read("pizza 0")).toMatchObject({ minor: null, clear: false });
    expect(read("pizza 1.2.3")).toMatchObject({ minor: null, clear: false });
  });
});

describe("amounts as people write them", () => {
  it.each([
    ["taxi 2x18,50", "2×18,50", 3700],
    ["taxi 2X18", "2×18", 3600],
    ["taxi 12,-", "12", 1200],
    ["taxi 12.–", "12", 1200],
    ["taxi 12,-€", "12", 1200],
    ["taxi €1.250,--", "1.250", 125000],
  ])("reads %j", (line, amount, minor) =>
    expect(read(line)).toMatchObject({ amount, minor, clear: true }),
  );

  it.each(["taxi 12-", "taxi 2x", "taxi 3xl"])("finds none in %j", (line) =>
    expect(read(line)).toBeNull(),
  );
});

describe("day", () => {
  it.each([
    ["petrol 55 yesterday", "Petrol", 5500, "2026-06-14"],
    ["Gestern tanken 55", "Tanken", 5500, "2026-06-14"],
    ["petrol 55 Today", "Petrol", 5500, "2026-06-15"],
    ["heute petrol 55", "Petrol", 5500, "2026-06-15"],
    ["museum 12 05.06.", "Museum", 1200, "2026-06-05"],
    ["parking 8 3.6.", "Parking", 800, "2026-06-03"],
    ["parking 8 15.6.", "Parking", 800, "2026-06-15"],
    // The last such day: nobody writes down what they will spend.
    ["parking 8 16.6.", "Parking", 800, "2025-06-16"],
    ["parking 8 29.2.", "Parking", 800, "2024-02-29"],
    ["museum 12 5.7.2026", "Museum", 1200, "2026-07-05"],
    ["museum 12 2025-12-24", "Museum", 1200, "2025-12-24"],
    ["12.50 24.12. 24 candles", "24 candles", 1250, "2025-12-24"],
  ])("reads %j", (line, title, minor, date) =>
    expect(read(line)).toMatchObject({ title, minor, date, clear: true }),
  );

  it.each(["museum 12 31.6.", "museum 12 5.13.", "museum 12 2026-02-30"])(
    "does not make up a day for %j",
    (line) => expect(read(line)?.date).toBeNull(),
  );

  it("leaves days that differ between countries, and two days, to a person", () => {
    expect(read("museum 12 05/06")).toMatchObject({
      title: "Museum 05/06",
      date: null,
    });
    expect(read("museum 12 5.6. 6.6.")).toMatchObject({
      title: "Museum",
      date: null,
      clear: false,
    });
  });

  it("takes 5.6 for an amount, and a day for nothing to pay", () => {
    expect(read("museum 5.6")).toMatchObject({ minor: 560, date: null });
    expect(read("museum 5.6.")).toBeNull();
    expect(read("museum yesterday")).toBeNull();
  });
});

describe("currency", () => {
  it.each(["€12", "12€", "12 €", "€ 12", "12eur", "EUR12", "EUR 12", "12 EUR"])(
    "takes %s for the group's own",
    (text) => {
      expect(read(`tea ${text}`)).toEqual({
        title: "Tea",
        amount: "12",
        minor: 1200,
        currency: "EUR",
        date: null,
        payer: null,
        category: null,
        clear: true,
      });
      expect(read(`${text} tea`)).toMatchObject({ title: "Tea", minor: 1200 });
    },
  );

  it.each([
    ["500 CZK", "CZK", 50000],
    ["500Kč", "CZK", 50000],
    ["500 kč", "CZK", 50000],
    ["$12", "USD", 1200],
    ["¥1200", "JPY", 1200],
    ["12 zł", "PLN", 1200],
    ["£12", "GBP", 1200],
  ])("lets a person check the rate of %s", (text, currency, minor) => {
    expect(read(`tea ${text}`)).toMatchObject({
      title: "Tea",
      currency,
      minor,
      clear: false,
    });
  });

  it("reads a shared sign as the group's own currency", () => {
    expect(read("tea $12", "CAD")).toMatchObject({
      currency: "CAD",
      clear: true,
    });
    expect(read("tea ¥12", "CNY")).toMatchObject({ currency: "CNY" });
  });

  it("does not take small words for currencies", () => {
    expect(read("all 20")).toMatchObject({
      title: "All",
      currency: "EUR",
      clear: true,
    });
    expect(read("ALL 20")).toMatchObject({ currency: "ALL", clear: false });
  });

  it("does not trip over words that JavaScript knows", () => {
    expect(read("constructor 20")).toMatchObject({
      title: "Constructor",
      currency: "EUR",
      date: null,
    });
  });

  it("does not believe two currencies at one number", () => {
    expect(read("€12$")).toBeNull();
  });
});

describe("payer", () => {
  it.each([
    ["@mi", "m"],
    ["@TOM", "t"],
    ["@toma", "z"],
    ["@annalena", "n"],
    ["@anna", "n"],
    ["@me", "a"],
    ["@m", "m"],
    ["@ich", "a"],
    ["@ad", "a"],
  ])("finds %s", (text, payer) => {
    expect(read(`tea 3 ${text}`)).toMatchObject({ payer, clear: true });
  });

  it.each(["@to", "@x", "@greta", "@.", "@i", "@mia @tom", "@mia @mia"])(
    "does not guess %s",
    (text) =>
      expect(read(`tea 3 ${text}`)).toMatchObject({
        title: "Tea",
        payer: null,
        clear: false,
      }),
  );

  it("leaves a lonely sign out", () => {
    expect(read("tea 3 @ #")).toMatchObject({ title: "Tea", clear: true });
  });
});

describe("category", () => {
  it.each([
    ["#food", "food"],
    ["#essen", "food"],
    ["#gr", "groceries"],
    ["#Geschenke", "gifts"],
    ["#transport", "transport"],
  ])("finds %s", (text, category) => {
    expect(read(`tea 3 ${text}`)).toMatchObject({ category, clear: true });
  });

  it.each(["#g", "#nothing", "#food #gifts"])("does not guess %s", (text) =>
    expect(read(`tea 3 ${text}`)).toMatchObject({
      category: null,
      clear: false,
    }),
  );
});

describe("completions", () => {
  const options = members.map(({ id, name }) => ({
    key: id,
    label: name,
    names: id === "a" ? ["me"] : [],
  }));
  const keys = (line: string) =>
    completions(line, "@", options).map(({ key }) => key);

  it("offers what the last word can become", () => {
    expect(completions("tea 3 @an", "@", options)).toEqual([
      { key: "n", label: "Anna Léna", line: "tea 3 @AnnaLéna " },
    ]);
    expect(keys("tea @to")).toEqual(["t", "z"]);
    expect(keys("@me")).toEqual(["a"]);
    // Real names come first.
    expect(keys("@m")).toEqual(["m", "a"]);
    expect(keys("tea\t@")).toHaveLength(members.length);
  });

  it.each(["tea", "a@mi", "@mia ", "@mia x", "#mi"])(
    "stays quiet for %j",
    (line) => expect(keys(line)).toEqual([]),
  );

  it("finishes a line that reads the same way", () => {
    const [first] = completions("tea 3 @an", "@", options);
    expect(read(first!.line)).toMatchObject({ payer: "n", clear: true });
  });
});

it("compares names without case, accents and spaces", () => {
  expect(plainName("Léa Müller")).toBe("leamuller");
});
