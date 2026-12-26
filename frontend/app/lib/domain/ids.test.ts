import { expect, test } from "vitest";
import { byAscii, isUlid, seed, timeOf, toBase32 } from "./ids";

test("base 32 is padded and leaves out I, L, O and U", () => {
  expect(toBase32(0n, 3)).toBe("000");
  expect(toBase32(33n, 3)).toBe("011");
  expect(
    Array.from({ length: 32 }, (_, i) => toBase32(BigInt(i), 1)).join(""),
  ).toBe("0123456789ABCDEFGHJKMNPQRSTVWXYZ");
});

test("the seed is the value of the last two characters", () => {
  expect(seed("01JGENTRY00000000000000000")).toBe(0);
  expect(seed("01JGENTRY0000000000000000Z")).toBe(31);
  expect(seed("01JGENTRY00000000000000010")).toBe(32);
  expect(seed("01JGENTRY000000000000000ZZ")).toBe(1023);
});

test("only 26 upper case characters below 8 are an id", () => {
  expect(isUlid("7ZZZZZZZZZZZZZZZZZZZZZZZZZ")).toBe(true);
  for (const text of [
    "8ZZZZZZZZZZZZZZZZZZZZZZZZZ",
    "01JGENTRY0000000000000000",
    "01JGENTRY000000000000000000",
    "01JGENTRY0000000000000000U",
    "01jgentry00000000000000000",
    " 01JGENTRY00000000000000000",
  ]) {
    expect(isUlid(text)).toBe(false);
  }
});

test("order is by character code", () => {
  expect(["b", "a", "B", "a"].sort(byAscii)).toEqual(["B", "a", "a", "b"]);
  expect(byAscii("a", "a")).toBe(0);
});

test("the time of an id has whole seconds", () => {
  expect(
    timeOf(
      toBase32(BigInt(Date.UTC(2026, 5, 15, 18, 0, 1, 999)), 10) +
        "0000000000000000",
    ),
  ).toBe("2026-06-15T18:00:01Z");
});
