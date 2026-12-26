import { describe, expect, it } from "vitest";

import { choiceOf, resolve, type SplitChoice } from "./defaultSplit";

const text = (points: number) => String(points / 100);
const ids = ["a", "b", "c"];

describe("choiceOf", () => {
  it("starts with one share each", () => {
    expect(choiceOf({ mode: "equal" }, ids, text)).toEqual({
      mode: "equal",
      shares: { a: 1, b: 1, c: 1 },
      percents: {},
    });
  });
  it("keeps stored shares", () => {
    const stored = { mode: "shares", values: { a: 2, b: 0 } } as const;
    expect(choiceOf(stored, ids, text)).toEqual({
      mode: "shares",
      shares: { a: 2, b: 0, c: 0 },
      percents: {},
    });
  });
  it("leaves the last percentage open, with the same result", () => {
    const values = { a: 5000, b: 2550, c: 2450 };
    const choice = choiceOf({ mode: "percent", values }, ids, text);
    expect(choice).toEqual({
      mode: "percent",
      shares: { a: 1, b: 1, c: 1 },
      percents: { a: "50", b: "25.5" },
    });
    expect(resolve(choice, ids).split).toEqual({ mode: "percent", values });
  });
  it("counts somebody new as nothing", () => {
    const stored = { mode: "percent", values: { b: 10000 } } as const;
    expect(choiceOf(stored, ids, text).percents).toEqual({ a: "0", b: "100" });
  });
});

describe("resolve", () => {
  const percent = (percents: Record<string, string>): SplitChoice => ({
    mode: "percent",
    shares: { a: 1 },
    percents,
  });

  it("needs nothing for equal parts", () => {
    const choice = { mode: "equal", shares: {}, percents: {} } as const;
    expect(resolve(choice, ids).split).toEqual({ mode: "equal" });
  });
  it("needs a share for somebody", () => {
    const shares = (a: number, b: number) =>
      resolve({ mode: "shares", shares: { a, b }, percents: {} }, ids).split;
    expect(shares(0, 2)).toEqual({ mode: "shares", values: { a: 0, b: 2 } });
    expect(shares(0, 0)).toBeNull();
  });
  it("shares the rest among untouched rows", () => {
    const { split, percents, left } = resolve(
      percent({ a: "50", b: " " }),
      ids,
    );
    expect(percents).toEqual({ a: 5000, b: 2500, c: 2500 });
    expect(split).toEqual({ mode: "percent", values: percents });
    expect(left).toBe(0);
  });
  it("tells how much is missing or too much", () => {
    const missing = resolve(percent({ a: "50", b: "20", c: "20" }), ids);
    expect(missing).toMatchObject({ split: null, left: 1000 });
    const over = resolve(percent({ a: "90", b: "20" }), ids);
    expect(over).toMatchObject({ split: null, left: -1000 });
  });
  it("refuses what is no percentage, and does not count it as missing", () => {
    const wrong = resolve(percent({ a: "x", b: "20", c: "20" }), ids);
    expect(wrong).toMatchObject({ split: null, left: 0 });
    expect(resolve(percent({ a: "101" }), ids).split).toBeNull();
    // The other rows add up, still nothing can be saved.
    expect(resolve(percent({ a: "x", b: "100" }), ids).split).toBeNull();
  });
});
