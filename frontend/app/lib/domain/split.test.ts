import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import type { Split } from "../client";
import { allocate, extraUnits, fillRest, splitWeights } from "./split";

const ids = ["A", "B", "C", "D", "E", "F"];
const amounts = fc.integer({ min: 0, max: 100_000_000_000 });
const turns = fc.integer({ min: 0, max: 1023 });
const weights = fc
  .dictionary(
    fc.constantFrom(...ids),
    fc.integer({ min: 0, max: 100_000_000_000 }),
    { minKeys: 1 },
  )
  .filter((all) => Object.values(all).some((weight) => weight > 0));
const sum = (values: Record<string, number>) =>
  Object.values(values).reduce((a, b) => a + b, 0);

describe("allocate", () => {
  test("adds up, is never negative and at most one unit from the exact share", async () => {
    await fc.assert(
      fc.property(amounts, weights, turns, (total, parts, turn) => {
        const shares = allocate(total, parts, turn);
        const whole = Object.values(parts).reduce((a, b) => a + BigInt(b), 0n);
        expect(Object.keys(shares).sort()).toEqual(Object.keys(parts).sort());
        expect(sum(shares)).toBe(total);
        for (const [id, share] of Object.entries(shares)) {
          const floor = Number(
            (BigInt(total) * BigInt(parts[id] ?? 0)) / whole,
          );
          expect(
            share === floor || (share === floor + 1 && parts[id] !== 0),
          ).toBe(true);
        }
      }),
    );
  });

  test("the odd cent goes around", () => {
    const everyone = { C: 1, A: 1, B: 1 };
    expect([0, 1, 2, 3].map((turn) => allocate(100, everyone, turn))).toEqual([
      { A: 34, B: 33, C: 33 },
      { A: 33, B: 34, C: 33 },
      { A: 33, B: 33, C: 34 },
      { A: 34, B: 33, C: 33 },
    ]);
  });

  test("somebody without a part never gets the odd cent", () => {
    expect(allocate(1, { A: 0, B: 1, C: 1 }, 0)).toEqual({ A: 0, B: 1, C: 0 });
  });
});

test("weights of an itemised bill count units and shared items exactly", () => {
  const split: Split = {
    mode: "items",
    members: ["A", "B", "C"],
    items: [
      { name: "Water", price: 300, units: {} },
      { name: "Cake", price: 700, units: { A: 2, B: 5 } },
    ],
  };
  // In 21sts: water 300 / 3 each, cake 700 / 7 a piece.
  expect(splitWeights(split)).toEqual({ A: 6300n, B: 12600n, C: 2100n });
});

test("an item that nobody shares yet weighs nothing", () => {
  const price = 1000;
  expect(
    splitWeights({
      mode: "items",
      members: [],
      items: [{ name: "Soup", price, units: {} }],
    }),
  ).toEqual({});
});

describe("extraUnits", () => {
  test("names who got the odd cents", () => {
    const split: Split = { mode: "equal", members: ["C", "A", "B"] };
    expect(extraUnits(1000, split, "01")).toEqual(["B"]);
    expect(extraUnits(1001, split, "02")).toEqual(["A", "C"]);
    expect(extraUnits(999, split, "01")).toEqual([]);
    expect(
      extraUnits(1000, { mode: "shares", values: { A: 1, B: 2 } }, "00"),
    ).toEqual(["B"]);
  });

  test("nobody, while nobody takes part", () => {
    expect(extraUnits(1000, { mode: "equal", members: [] }, "00")).toEqual([]);
    expect(
      extraUnits(1000, { mode: "shares", values: { A: 0 } }, "00"),
    ).toEqual([]);
  });
});

describe("fillRest", () => {
  test("untouched rows share what is left", () => {
    expect(fillRest(1000, { A: 300 }, ["B", "C", "D"], 1)).toEqual({
      values: { A: 300, B: 233, C: 234, D: 233 },
      left: 0,
    });
    expect(fillRest(300, { A: 300 }, ["B"], 0)).toEqual({
      values: { A: 300, B: 0 },
      left: 0,
    });
    expect(fillRest(100, {}, ["A", "B"], 0)).toEqual({
      values: { A: 50, B: 50 },
      left: 0,
    });
  });

  test("says what is missing or too much when nobody can take it", () => {
    expect(fillRest(1000, { A: 300, B: 200 }, [], 0)).toEqual({
      values: { A: 300, B: 200 },
      left: 500,
    });
    expect(fillRest(1000, { A: 1100 }, ["B"], 0)).toEqual({
      values: { A: 1100, B: 0 },
      left: -100,
    });
    expect(fillRest(1000, { A: 1000 }, [], 0)).toEqual({
      values: { A: 1000 },
      left: 0,
    });
  });
});
