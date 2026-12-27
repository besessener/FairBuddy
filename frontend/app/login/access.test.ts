import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { loadAccess } from "./access";

const fetch = vi.fn<typeof globalThis.fetch>();
const OPEN = { limit: null, isFull: false };

beforeEach(() => {
  vi.stubGlobal("fetch", fetch.mockReset());
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("says who may have an account", async () => {
  const access = { limit: 100, isFull: true };
  fetch.mockResolvedValue(Response.json(access));
  expect(await loadAccess()).toEqual(access);
});

it("shows the form when nobody can say", async () => {
  fetch.mockResolvedValue(new Response("<html>", { status: 404 }));
  expect(await loadAccess()).toEqual(OPEN);
});

it("waits no longer than five seconds", async () => {
  const abort = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(abort.signal);
  fetch.mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error()));
        setTimeout(() => abort.abort());
      }),
  );
  expect(await loadAccess()).toEqual(OPEN);
  expect(timeout).toHaveBeenCalledWith(5_000);
  expect(fetch).toHaveBeenCalledTimes(1);
});
