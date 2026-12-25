import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError, backoffMs, isTransient, wait, withRetry } from "./retry";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("an error has empty details unless told", () => {
  expect(new ApiError(404, "not_found")).toMatchObject({
    name: "ApiError",
    message: "not_found",
    status: 404,
    code: "not_found",
    fields: [],
    current: null,
    retryAfterMs: undefined,
  });
});

it.each([
  [0, true],
  [400, false],
  [401, false],
  [404, false],
  [408, true],
  [409, false],
  [422, false],
  [425, true],
  [429, true],
  [499, false],
  [500, true],
  [503, true],
])("status %i can be tried again: %s", (status, expected) => {
  expect(isTransient(new ApiError(status, "internal"))).toBe(expected);
});

describe("waiting", () => {
  it("doubles from half a second to thirty seconds", () => {
    const most = [1, 2, 3, 6, 7, 8, 100].map((failures) =>
      backoffMs(failures, () => 1),
    );
    expect(most).toEqual([500, 1000, 2000, 16_000, 30_000, 30_000, 30_000]);
  });

  it("is anything up to that, in whole milliseconds", () => {
    expect(backoffMs(1, () => 0)).toBe(0);
    expect(backoffMs(2, () => 0.12345)).toBe(123);
    expect(backoffMs(1)).toBeLessThanOrEqual(500);
  });

  it("ends early when nobody waits any more", async () => {
    const abort = new AbortController();
    const waiting = wait(1000, abort.signal);
    abort.abort(new Error("gone"));
    await expect(waiting).rejects.toThrow("gone");
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("trying again", () => {
  const always = () => true;
  const down = () => new ApiError(0, "network", { retryAfterMs: 700 });

  it("gives up after three tries, with the last error", async () => {
    const last = down();
    const run = vi
      .fn()
      .mockRejectedValueOnce(down())
      .mockRejectedValueOnce(down())
      .mockRejectedValueOnce(last);
    const result = withRetry(run, always).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(699);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(run).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(700);
    expect(await result).toBe(last);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("returns the first answer", async () => {
    const run = vi.fn().mockRejectedValueOnce(down()).mockResolvedValue("yes");
    const result = withRetry(run, always);
    await vi.runAllTimersAsync();
    expect(await result).toBe("yes");
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("waits half a second at most when the server does not say", async () => {
    const error = new ApiError(503, "busy");
    const run = vi.fn().mockRejectedValueOnce(error).mockResolvedValue("yes");
    void withRetry(run, always);
    await vi.advanceTimersByTimeAsync(500);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it("only happens for errors that can pass", async () => {
    const refused = new ApiError(422, "invalid");
    const run = vi.fn().mockRejectedValue(refused);
    await expect(withRetry(run, isTransient)).rejects.toBe(refused);
    const broken = vi.fn().mockRejectedValue(new TypeError("bug"));
    await expect(withRetry(broken, always)).rejects.toThrow("bug");
    expect(run).toHaveBeenCalledTimes(1);
    expect(broken).toHaveBeenCalledTimes(1);
  });
});
