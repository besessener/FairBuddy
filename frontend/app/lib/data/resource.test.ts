import { expect, it, vi } from "vitest";

import type { ApiClient } from "../client";
import { LOADING, watchResource } from "./resource";
import { ApiError } from "./retry";

const flush = () => new Promise((resolve) => setImmediate(resolve));

function source(client: ApiClient | null) {
  const listeners = new Set<() => void>();
  const reloads = new Set<() => void>();
  const on = (all: Set<() => void>) => (listener: () => void) => {
    all.add(listener);
    return () => void all.delete(listener);
  };
  return {
    client,
    getClient() {
      return this.client;
    },
    subscribe: on(listeners),
    onResources: on(reloads),
    change(next: ApiClient | null) {
      this.client = next;
      listeners.forEach((listener) => listener());
    },
    sent: () => reloads.forEach((reload) => reload()),
    count: () => listeners.size + reloads.size,
  };
}
const client = (name: string) => ({ name }) as unknown as ApiClient;
const ready = (data: unknown) => ({ status: "ready", data, error: null });

it("loads, and again when something was sent", async () => {
  const from = source(client("a"));
  const load = vi.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
  const show = vi.fn();
  const watch = watchResource(from, load, show);
  expect(show.mock.calls).toEqual([[LOADING]]);
  await flush();
  expect(show).toHaveBeenLastCalledWith(ready(1));
  from.change(from.client);
  expect(load).toHaveBeenCalledTimes(1);
  from.sent();
  await flush();
  expect(show).toHaveBeenLastCalledWith(ready(2));
  expect(show).toHaveBeenCalledTimes(3);
  watch.close();
  expect(from.count()).toBe(0);
});

it("waits for the client, and starts again with another one", async () => {
  const from = source(null);
  const load = vi.fn(async (given: ApiClient) => given as unknown);
  const show = vi.fn();
  watchResource(from, load, show);
  from.sent();
  await flush();
  expect(load).not.toHaveBeenCalled();
  const [a, b] = [client("a"), client("b")];
  from.change(a);
  await flush();
  expect(show).toHaveBeenLastCalledWith(ready(a));
  from.change(b);
  expect(show).toHaveBeenLastCalledWith(LOADING);
  await flush();
  expect(show).toHaveBeenLastCalledWith(ready(b));
});

it("shows old data when it cannot be refreshed, unless somebody asked", async () => {
  const from = source(client("a"));
  const down = new ApiError(0, "network");
  const load = vi
    .fn()
    .mockRejectedValueOnce(down)
    .mockResolvedValueOnce(1)
    .mockRejectedValue(down);
  const show = vi.fn();
  const watch = watchResource(from, load, show);
  await flush();
  const failed = (data: unknown) => ({ status: "failed", data, error: down });
  expect(show).toHaveBeenLastCalledWith(failed(null));
  watch.reload();
  await flush();
  expect(show).toHaveBeenLastCalledWith(ready(1));
  from.sent();
  await flush();
  expect(show).toHaveBeenLastCalledWith(ready(1));
  watch.reload();
  await flush();
  expect(show).toHaveBeenLastCalledWith(failed(1));
});

it("treats a surprise as a failure of the server", async () => {
  const show = vi.fn();
  const load = vi.fn().mockRejectedValue(new TypeError("bug"));
  watchResource(source(client("a")), load, show);
  await flush();
  expect(show.mock.lastCall?.[0]).toMatchObject({
    status: "failed",
    error: { status: 500, code: "internal" },
  });
});

it("ignores answers that nobody waits for any more", async () => {
  const from = source(client("a"));
  const answers: ((value: number) => void)[] = [];
  const signals: AbortSignal[] = [];
  const load = vi.fn((_client: ApiClient, signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<number>((resolve, reject) => {
      answers.push(resolve);
      signal.addEventListener("abort", () => {
        if (answers.length > 2) reject(new Error("aborted"));
      });
    });
  });
  const show = vi.fn();
  const watch = watchResource(from, load, show);
  watch.reload();
  expect(signals[0]?.aborted).toBe(true);
  answers[1]!(2);
  answers[0]!(1);
  await flush();
  expect(show).toHaveBeenLastCalledWith(ready(2));
  expect(show).toHaveBeenCalledTimes(2);
  watch.reload();
  watch.close();
  await flush();
  expect(signals[2]?.aborted).toBe(true);
  expect(show).toHaveBeenCalledTimes(2);
});
