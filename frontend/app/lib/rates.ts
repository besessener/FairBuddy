import type { CurrencyCode, IsoDate, RateSource, RateString } from "./client";
import { todayUtc } from "./clock";
import { isRate } from "./domain/convert";

const SERVICE = "https://api.frankfurter.dev/v2/rates";
const TIMEOUT_MS = 10_000;

interface Rate {
  rate: RateString;
  date: IsoDate;
}
/** The part of a key-value store that keeps rates for later, also across reloads. */
export interface RateStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: Rate): Promise<unknown>;
}

function memoryStore(): RateStore {
  const kept = new Map<string, Rate>();
  return {
    get: async (key) => kept.get(key),
    set: async (key, value) => kept.set(key, value),
  };
}

let store = memoryStore();

/** Called once by the data layer with its `kv` store. Until then, and with null, rates are kept in memory. */
export function keepRatesIn(next: RateStore | null): void {
  store = next ?? memoryStore();
}

async function read(key: string): Promise<Rate | undefined> {
  return store.get(key).catch(() => undefined) as Promise<Rate | undefined>;
}

/** Plain decimal text with at most 12 decimals; very small numbers print with an exponent. */
function rateText(rate: number): RateString {
  const text = String(rate);
  return isRate(text) ? text : rate.toFixed(12).replace(/\.?0+$/, "");
}

async function write(key: string, rate: Rate): Promise<void> {
  await store.set(key, rate).catch(() => undefined);
}

async function fetchRate(
  from: CurrencyCode,
  to: CurrencyCode,
  date: IsoDate,
  signal?: AbortSignal,
): Promise<Rate> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  const response = await fetch(
    `${SERVICE}?date=${date}&base=${from}&quotes=${to}`,
    {
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    },
  );
  if (!response.ok) throw new Error(`rate service answered ${response.status}`);
  const [row] = (await response.json()) as { date: IsoDate; rate: number }[];
  const rate = rateText(Number(row?.rate));
  if (!row || !isRate(rate)) throw new Error("no rate");
  return { rate, date: row.date };
}

/**
 * Days that are still to come use today's rate. Without an answer from the service the last known rate of the pair
 * is returned with its own date; rejects when there is none.
 */
export const rates: RateSource = {
  async getRate(from, to, date, signal) {
    const today = todayUtc();
    const day = date < today ? date : today;
    const pair = `rate:${from}:${to}`;
    const known = await read(`${pair}:${day}`);
    if (known) return known;
    try {
      const rate = await fetchRate(from, to, day, signal);
      // Today's rate can still be published, so only past days are final.
      if (day < today) await write(`${pair}:${day}`, rate);
      const last = await read(pair);
      if (!last || last.date <= rate.date) await write(pair, rate);
      return rate;
    } catch (error) {
      signal?.throwIfAborted();
      const last = await read(pair);
      if (last) return last;
      throw error;
    }
  },
};
