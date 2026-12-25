import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { preloadLater } from "./preload";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("loads after a while, and the second list after the first", async () => {
  const order: string[] = [];
  const load = (name: string, ms: number) => async () => {
    await new Promise((done) => setTimeout(done, ms));
    order.push(name);
  };
  preloadLater([load("a", 50), load("b", 10)], [load("c", 0)], 1000);
  await vi.advanceTimersByTimeAsync(1009);
  expect(order).toEqual([]);
  await vi.advanceTimersByTimeAsync(100);
  expect(order).toEqual(["b", "a", "c"]);
});

test("goes on when a file cannot be loaded", async () => {
  const next = vi.fn(async () => undefined);
  preloadLater([async () => Promise.reject(new Error("offline"))], [next], 5);
  await vi.advanceTimersByTimeAsync(5);
  expect(next).toHaveBeenCalledOnce();
});

test("stops when the screen is gone", async () => {
  const load = vi.fn(async () => undefined);
  preloadLater([load], [], 5)();
  await vi.advanceTimersByTimeAsync(50);
  expect(load).not.toHaveBeenCalled();
});
