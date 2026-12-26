import { afterEach, expect, test, vi } from "vitest";
import { setClock } from "./clock";
import { isUlid, timeOf } from "./domain/ids";
import { siblingId, ulid } from "./ulid";

const NOW = Date.UTC(2090, 0, 1);
afterEach(() => {
  setClock(null);
  vi.restoreAllMocks();
});

test("ids are valid, start with the time and rise within one millisecond", () => {
  setClock(() => NOW);
  const ids = Array.from({ length: 200 }, ulid);
  expect(ids.every(isUlid)).toBe(true);
  expect(timeOf(ids[0] ?? "")).toBe("2090-01-01T00:00:00Z");
  expect([...ids].sort()).toEqual(ids);
  expect(new Set(ids).size).toBe(200);
});

test("ids go on rising when the clock goes back", () => {
  setClock(() => NOW + 1000);
  const before = ulid();
  setClock(() => NOW);
  expect(ulid() > before).toBe(true);
});

test("80 random bits fill the last 16 characters", () => {
  setClock(() => NOW + 2000);
  vi.spyOn(crypto, "getRandomValues").mockImplementation((array) => {
    (array as unknown as Uint8Array).set([255, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
    return array;
  });
  expect(ulid().slice(10)).toBe("ZW00000000000001");
});

test("a sibling keeps the time and the last two characters", () => {
  const id = "01JGENTRYABCDEFGHJKMNPQRST";
  const siblings = Array.from({ length: 50 }, () => siblingId(id));
  expect(new Set([id, ...siblings]).size).toBe(51);
  for (const sibling of siblings) {
    expect(isUlid(sibling)).toBe(true);
    expect(sibling.slice(0, 10) + sibling.slice(24)).toBe("01JGENTRYAST");
  }
});
