import * as fc from "fast-check";
import { expect, test } from "vitest";
import type { PerMember } from "../client";
import { transfers } from "./transfers";

function balancesOf(max: number) {
  return fc
    .array(fc.integer({ min: -30, max: 30 }), {
      minLength: 1,
      maxLength: max - 1,
    })
    .map((values) => {
      const all = [...values, -values.reduce((a, b) => a + b, 0)];
      return Object.fromEntries(
        all.map((value, index) => [String.fromCharCode(65 + index), value]),
      );
    });
}

/** Tries every way to pay; each step settles the first open balance with one of the opposite sign. */
function fewest(values: number[]): number {
  const [first, ...rest] = values.filter(Boolean);
  if (first === undefined) return 0;
  const options = rest.flatMap((other, index) =>
    Math.sign(other) === -Math.sign(first)
      ? [
          1 +
            fewest(
              rest.map((value, k) => (k === index ? value + first : value)),
            ),
        ]
      : [],
  );
  return Math.min(...options);
}

function settle(balances: PerMember): PerMember {
  const left = { ...balances };
  for (const { from, to, amount } of transfers(balances)) {
    expect(amount).toBeGreaterThan(0);
    left[from] = (left[from] ?? 0) + amount;
    left[to] = (left[to] ?? 0) - amount;
  }
  return left;
}

test("payments settle everybody in fewer steps than people", async () => {
  await fc.assert(
    fc.property(balancesOf(16), (balances) => {
      expect(
        Object.values(settle(balances)).every((value) => value === 0),
      ).toBe(true);
      const open = Object.values(balances).filter(Boolean).length;
      expect(transfers(balances).length).toBeLessThanOrEqual(
        Math.max(0, open - 1),
      );
    }),
  );
});

test("no other way needs fewer payments, up to six people", async () => {
  await fc.assert(
    fc.property(balancesOf(6), (balances) => {
      expect(transfers(balances)).toHaveLength(fewest(Object.values(balances)));
    }),
  );
});

test("balances that do not add up still end", () => {
  expect(transfers({ A: 5, B: 3 })).toEqual([]);
  expect(transfers({ A: 5, B: -3 })).toEqual([
    { from: "B", to: "A", amount: 3 },
  ]);
  const many = Object.fromEntries(
    Array.from({ length: 14 }, (_, i) => [String.fromCharCode(65 + i), i + 1]),
  );
  expect(transfers(many)).toEqual([]);
});
