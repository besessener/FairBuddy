import type { Ulid } from "./client";
import { now } from "./clock";
import { toBase32 } from "./domain/ids";

let last = 0n;

function randomBits(bytes: number): bigint {
  return crypto
    .getRandomValues(new Uint8Array(bytes))
    .reduce((sum, byte) => (sum << 8n) | BigInt(byte), 0n);
}

/** Every id sorts after the one before, also within one millisecond and when the clock goes back. */
export function ulid(): Ulid {
  const candidate = (BigInt(now()) << 80n) | randomBits(10);
  last = candidate > last ? candidate : last + 1n;
  return toBase32(last, 26);
}

/** A new id with the same time and the same last two characters: order and odd cents stay as they are. */
export function siblingId(id: Ulid): Ulid {
  return id.slice(0, 10) + toBase32(randomBits(9), 14) + id.slice(24);
}
