import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { keepSent, readSent, type Sent } from "./sent";

const sent: Sent = {
  group: "g",
  payer: "a",
  payee: "b",
  amount: 500,
  method: "bank",
};
let stored: Map<string, string>;

beforeEach(() => {
  stored = new Map();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
    removeItem: (key: string) => stored.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("remembers what somebody went off to send", () => {
  keepSent(sent);
  expect([...stored.keys()]).toEqual(["fairbuddy.sent"]);
  expect(readSent("g", { payer: "a", payee: "b" })).toEqual(sent);
  keepSent(null);
  expect(stored.size).toBe(0);
  expect(readSent("g", { payer: "a", payee: "b" })).toBeNull();
});

it("asks only on the screen it belongs to", () => {
  keepSent(sent);
  expect(readSent("x", { payer: "a", payee: "b" })).toBeNull();
  expect(readSent("g", { payer: "x", payee: "b" })).toBeNull();
  expect(readSent("g", { payer: "a", payee: "x" })).toBeNull();
});

it("does without storage", () => {
  vi.stubGlobal("sessionStorage", undefined);
  expect(() => keepSent(sent)).not.toThrow();
  expect(readSent("g", { payer: "a", payee: "b" })).toBeNull();
});
