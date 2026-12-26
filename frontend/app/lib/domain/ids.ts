import type { IsoTime, Ulid } from "../client";

const BASE32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** The lowest `length` base 32 digits of a value, padded with zeros. */
export function toBase32(value: bigint, length: number): string {
  let text = "";
  for (let rest = value; text.length < length; rest >>= 5n) {
    text = BASE32.charAt(Number(rest & 31n)) + text;
  }
  return text;
}

/** Value of the last two characters, 0 to 1023. It decides who gets the odd cent. */
export function seed(id: Ulid): number {
  return (
    BASE32.indexOf(id.charAt(id.length - 2)) * 32 +
    BASE32.indexOf(id.charAt(id.length - 1))
  );
}

export function isUlid(text: string): boolean {
  return /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(text);
}

/** ASCII order. Never `localeCompare`: the server sorts the same way. */
export function byAscii(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** When an id was made, in whole seconds. */
export function timeOf(id: Ulid): IsoTime {
  const ms = Array.from(id.slice(0, 10)).reduce(
    (time, char) => time * 32 + BASE32.indexOf(char),
    0,
  );
  return `${new Date(ms).toISOString().slice(0, 19)}Z`;
}
