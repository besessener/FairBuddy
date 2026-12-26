import { expect, it } from "vitest";

import type { Entry } from "../../../lib/client";
import { audit } from "./audit";

const entry = (
  id: string,
  kind: Entry["kind"],
  paid: Entry["paid"],
  shares: Entry["shares"],
) => ({ id, kind, paid, shares, payers: paid }) as Entry;

const entries = [
  entry("dinner", "expense", { a: 900 }, { a: 300, b: 600 }),
  entry("taxi", "expense", { b: 100 }, { a: 50, b: 50 }),
  entry("deposit", "refund", { b: 40 }, { a: 20, b: 20 }),
  entry("back", "payment", { b: 200 }, { a: 200 }),
  entry("again", "payment", { a: 30 }, { b: 30 }),
  entry("others", "expense", { b: 10 }, { c: 10 }),
];

it("adds up what makes a balance", () => {
  const { lines, ...sums } = audit(entries, "a");
  expect(sums).toEqual({
    paid: 900,
    share: 330,
    sent: 30,
    received: 200,
    balance: 400,
  });
  expect(sums.balance).toBe(sums.paid - sums.share + sums.sent - sums.received);
  expect(
    lines.map(({ entry, paid, share, effect }) => [
      entry.id,
      paid,
      share,
      effect,
    ]),
  ).toEqual([
    ["dinner", 900, 300, 600],
    ["taxi", 0, 50, -50],
    ["deposit", 0, 20, 20],
    ["back", 0, 200, -200],
    ["again", 30, 0, 30],
  ]);
});

it("is empty for somebody without entries", () => {
  expect(audit(entries, "x")).toEqual({
    paid: 0,
    share: 0,
    sent: 0,
    received: 0,
    balance: 0,
    lines: [],
  });
});
