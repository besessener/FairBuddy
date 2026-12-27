import { expect, test } from "vitest";
import type { Entry, Group } from "../client";
import { toCsv } from "./csv";

const group = {
  currency: "EUR",
  members: [
    { id: "A", name: "Ada" },
    { id: "B", name: "=Ben; B" },
  ],
} as Group;
const entry = (change: Partial<Entry>) =>
  ({
    date: "2026-06-15",
    title: "Dinner",
    category: "food",
    kind: "expense",
    amount: 1000,
    currency: "EUR",
    rate: null,
    baseAmount: 1000,
    baseCurrency: "EUR",
    payers: { A: 1000 },
    shares: { A: 500, B: 500 },
    ...change,
  }) as Entry;
const lines = (csv: string) => {
  expect(csv.startsWith("\ufeff")).toBe(true);
  expect(csv.endsWith("\r\n")).toBe(true);
  return csv.slice(1, -2).split("\r\n");
};

test("English: commas between cells, a dot in amounts", () => {
  const foreign = {
    amount: 500,
    currency: "JPY",
    rate: "0.0061",
    baseAmount: 305,
    shares: { A: 305 },
  };
  const labels = {
    amount: "Amount",
    baseAmount: "Amount in {currency}",
    food: "Food, drinks",
    expense: "Expense",
  };
  expect(
    lines(
      toCsv(
        group,
        [entry({ title: 'Say "hi", please' }), entry(foreign)],
        "en",
        labels,
      ),
    ),
  ).toEqual([
    "date,title,category,kind,Amount,currency,rate,Amount in EUR,paidBy,Ada,'=Ben; B",
    '2026-06-15,"Say ""hi"", please","Food, drinks",Expense,10.00,EUR,,10.00,Ada,5.00,5.00',
    '2026-06-15,Dinner,"Food, drinks",Expense,500,JPY,0.0061,3.05,Ada,3.05,0.00',
  ]);
});

test("German: semicolons between cells, a comma in amounts", () => {
  const shared = entry({ rate: "1.5", payers: { B: 400, A: 600 } });
  expect(lines(toCsv(group, [shared], "de", { date: "Datum" }))).toEqual([
    `Datum;title;category;kind;amount;currency;rate;baseAmount;paidBy;Ada;"'=Ben; B"`,
    '2026-06-15;Dinner;food;expense;10,00;EUR;1,5;10,00;"Ada 6,00 + =Ben; B 4,00";5,00;5,00',
  ]);
});

test("money back is negative and a payment is not", () => {
  const refund = entry({ kind: "refund" });
  const payment = entry({
    kind: "payment",
    category: null,
    title: "",
    shares: { B: 1000 },
  });
  expect(lines(toCsv(group, [refund, payment], "en", {})).slice(1)).toEqual([
    "2026-06-15,Dinner,food,refund,-10.00,EUR,,-10.00,Ada,-5.00,-5.00",
    "2026-06-15,,,payment,10.00,EUR,,10.00,Ada,0.00,10.00",
  ]);
});

test.each([
  ["=1+1", "'=1+1"],
  ["+1", "'+1"],
  ["-1", "'-1"],
  ["@a", "'@a"],
  ["\ta", "'\ta"],
  ["\ra", `"'\ra"`],
  ["a=1", "a=1"],
  ["Dinner;=1+1;", "Dinner;'=1+1;"],
  ["a;  @b", "a;  '@b"],
  ["a,-1,+2", `"a,'-1,'+2"`],
  ["a\t=1", "a\t'=1"],
  ['x;"=1+1;', `"x;""'=1+1;"`],
  ['x, "" =1+1,', `"x, """" '=1+1,"`],
  ["x;'=1+1", "x;'=1+1"],
  ["a, b;c - d", `"a, b;c - d"`],
  ["a\nb", '"a\nb"'],
])("the text %j cannot run as a formula", (title, cell) => {
  expect(toCsv(group, [entry({ title })], "en", {})).toContain(
    `2026-06-15,${cell},food`,
  );
});
