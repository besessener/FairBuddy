import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { setClock } from "./clock";
import { rates } from "./rates";
import { keepRatesIn, type RateStore } from "./rateStore";

const request =
  vi.fn<(url: string, options: { signal: AbortSignal }) => Promise<Response>>();
const answer = (rate: unknown, date: string) =>
  Response.json([{ date, base: "USD", quote: "EUR", rate }]);

beforeEach(() => {
  setClock(() => Date.UTC(2026, 5, 15, 12));
  vi.stubGlobal("fetch", request);
  keepRatesIn(null);
});
afterEach(() => {
  setClock(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
  request.mockReset();
});

test("asks for the day and says which day the rate is from", async () => {
  request.mockResolvedValue(answer(0.8533, "2026-06-12"));
  expect(await rates.getRate("USD", "EUR", "2026-06-14")).toEqual({
    rate: "0.8533",
    date: "2026-06-12",
  });
  expect(request.mock.calls[0]?.[0]).toBe(
    "https://api.frankfurter.dev/v2/rates?date=2026-06-14&base=USD&quotes=EUR",
  );
});

test("a day to come uses today's rate", async () => {
  request.mockResolvedValue(answer(0.8533, "2026-06-15"));
  await rates.getRate("USD", "EUR", "2026-07-01");
  expect(request.mock.calls[0]?.[0]).toContain("date=2026-06-15&");
});

test.each([
  [24.464, "24.464"],
  [1, "1"],
  [1.25e-7, "0.000000125"],
  [0.1234567890123456, "0.123456789012"],
  [25000, "25000"],
  [3e-7 + 100, "100.0000003"],
])("the rate %s is %s", async (rate, text) => {
  request.mockResolvedValue(answer(rate, "2026-06-15"));
  expect((await rates.getRate("USD", "EUR", "2026-06-15")).rate).toBe(text);
});

describe("keeping rates", () => {
  test("a past day is asked for once, today again", async () => {
    request.mockImplementation(async () => answer(0.85, "2026-06-12"));
    await rates.getRate("USD", "EUR", "2026-06-13");
    expect(await rates.getRate("USD", "EUR", "2026-06-13")).toEqual({
      rate: "0.85",
      date: "2026-06-12",
    });
    expect(request).toHaveBeenCalledTimes(1);
    await rates.getRate("USD", "EUR", "2026-06-15");
    await rates.getRate("USD", "EUR", "2026-06-15");
    expect(request).toHaveBeenCalledTimes(3);
    await rates.getRate("EUR", "USD", "2026-06-13");
    expect(request).toHaveBeenCalledTimes(4);
  });

  test("without an answer the newest known rate of the pair is used", async () => {
    request.mockResolvedValueOnce(answer(0.9, "2026-06-12"));
    await rates.getRate("USD", "EUR", "2026-06-12");
    request.mockResolvedValueOnce(answer(0.8, "2025-01-10"));
    await rates.getRate("USD", "EUR", "2025-01-10");
    request.mockRejectedValue(new TypeError("offline"));
    expect(await rates.getRate("USD", "EUR", "2026-06-15")).toEqual({
      rate: "0.9",
      date: "2026-06-12",
    });
    request.mockResolvedValueOnce(answer(0.7, "2026-06-15"));
    await rates.getRate("USD", "EUR", "2026-06-15");
    expect((await rates.getRate("USD", "EUR", "2026-06-15")).rate).toBe("0.7");
    await expect(rates.getRate("CZK", "EUR", "2026-06-15")).rejects.toThrow(
      "offline",
    );
  });

  test("uses the store it is given and goes on when that fails", async () => {
    const kept = new Map<string, unknown>();
    keepRatesIn({
      get: async (key) => kept.get(key),
      set: async (key, value) => kept.set(key, value),
    });
    request.mockImplementation(async () => answer(0.85, "2026-06-12"));
    await rates.getRate("USD", "EUR", "2026-06-13");
    expect(Object.fromEntries(kept)).toEqual({
      "rate:USD:EUR:2026-06-13": { rate: "0.85", date: "2026-06-12" },
      "rate:USD:EUR": { rate: "0.85", date: "2026-06-12" },
    });
    const broken = vi.fn(() => Promise.reject(new Error("blocked")));
    keepRatesIn({ get: broken, set: broken } satisfies RateStore);
    expect((await rates.getRate("USD", "EUR", "2026-06-13")).rate).toBe("0.85");
    expect(broken).toHaveBeenCalled();
  });
});

describe("bad answers", () => {
  test.each([
    ["an error", new Response("{}", { status: 503 }), "503"],
    ["an empty list", Response.json([]), "no rate"],
    ["a rate of 0", answer(0, "2026-06-15"), "no rate"],
    ["a text", answer("many", "2026-06-15"), "no rate"],
  ])("%s is refused", async (_, response, message) => {
    request.mockResolvedValue(response);
    await expect(rates.getRate("USD", "EUR", "2026-06-15")).rejects.toThrow(
      message,
    );
  });

  test("giving up on purpose is not answered with an old rate", async () => {
    request.mockResolvedValueOnce(answer(0.9, "2026-06-15"));
    await rates.getRate("USD", "EUR", "2026-06-15");
    const controller = new AbortController();
    request.mockImplementation(
      (_, { signal }) =>
        new Promise((_resolve, reject) =>
          signal.addEventListener("abort", () =>
            reject(signal.reason as Error),
          ),
        ),
    );
    const waiting = rates.getRate(
      "USD",
      "EUR",
      "2026-06-15",
      controller.signal,
    );
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(2));
    controller.abort(new Error("closed"));
    await expect(waiting).rejects.toThrow("closed");
  });

  test("waits 10 seconds at most, with and without a signal", async () => {
    const timeout = vi
      .spyOn(AbortSignal, "timeout")
      .mockReturnValue(AbortSignal.abort(new Error("too slow")));
    request.mockImplementation((_, { signal }) => {
      signal.throwIfAborted();
      return Promise.resolve(answer(1, "2026-06-15"));
    });
    await expect(rates.getRate("USD", "EUR", "2026-06-15")).rejects.toThrow(
      "too slow",
    );
    await expect(
      rates.getRate("USD", "EUR", "2026-06-15", new AbortController().signal),
    ).rejects.toThrow("too slow");
    expect(timeout).toHaveBeenCalledWith(10_000);
    timeout.mockRestore();
  });
});
