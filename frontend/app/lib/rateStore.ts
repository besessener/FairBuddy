import type { IsoDate, RateString } from "./client";

export interface Rate {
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

export const ratesKept = (): RateStore => store;
