import { afterEach, expect, test, vi } from "vitest";
import { now, setClock, todayLocal, todayUtc } from "./clock";

afterEach(() => {
  setClock(null);
  vi.restoreAllMocks();
  vi.useRealTimers();
});

test("the clock is the device's until another one is set", () => {
  vi.useFakeTimers({ now: 5000 });
  expect(now()).toBe(5000);
  setClock(() => 42);
  expect(now()).toBe(42);
  setClock(null);
  expect(now()).toBe(5000);
});

test("today depends on the place for people, but not for schedules", () => {
  // A new year has begun here while it is still the old one in UTC. Worker threads cannot change their time zone.
  setClock(() => Date.UTC(2026, 11, 31, 23, 30));
  vi.spyOn(Date.prototype, "getFullYear").mockReturnValue(2027);
  vi.spyOn(Date.prototype, "getMonth").mockReturnValue(0);
  vi.spyOn(Date.prototype, "getDate").mockReturnValue(1);
  expect([todayLocal(), todayUtc()]).toEqual(["2027-01-01", "2026-12-31"]);
});
