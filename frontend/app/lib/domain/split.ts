import type {
  EntryId,
  FieldError,
  Item,
  MemberId,
  Minor,
  PerMember,
  Split,
} from "../client";
import { byAscii, seed } from "./ids";
import { LIMITS } from "./limits";

export { seed };

type Weights = PerMember<number | bigint>;

function sum(weights: Weights): bigint {
  return Object.values(weights).reduce<bigint>(
    (total, weight) => total + BigInt(weight),
    0n,
  );
}

function equalWeights(members: readonly MemberId[]): PerMember<number> {
  return Object.fromEntries(members.map((id) => [id, 1]));
}

/**
 * Splits `total` >= 0 by whole weights >= 0 whose sum is above 0. Units that are left over go to the
 * largest remainders; among equal ones `turn` decides who is first.
 */
export function allocate(
  total: Minor,
  weights: Weights,
  turn: number,
): PerMember {
  const whole = sum(weights);
  const amount = BigInt(total);
  const positive = Object.entries(weights)
    .filter(([, weight]) => weight > 0)
    .sort(([a], [b]) => byAscii(a, b));
  const count = positive.length;
  const parts = positive.map(([id, weight], index) => {
    const product = amount * BigInt(weight);
    const place = (((index - turn) % count) + count) % count;
    return { id, share: product / whole, rest: product % whole, place };
  });
  const left = Number(
    amount - parts.reduce((given, part) => given + part.share, 0n),
  );
  const out: PerMember = Object.fromEntries(
    Object.keys(weights).map((id) => [id, 0]),
  );
  parts
    .sort((a, b) =>
      a.rest === b.rest ? a.place - b.place : a.rest > b.rest ? -1 : 1,
    )
    .forEach((part, rank) => {
      out[part.id] = Number(part.share) + (rank < left ? 1 : 0);
    });
  return out;
}

function gcd(a: bigint, b: bigint): bigint {
  return b === 0n ? a : gcd(b, a % b);
}

function itemWeights({
  members,
  items,
}: Extract<Split, { mode: "items" }>): PerMember<bigint> {
  const rows = items
    .map((item) => {
      const units =
        Object.keys(item.units).length > 0 ? item.units : equalWeights(members);
      return { price: BigInt(item.price), units, all: sum(units) };
    })
    // While somebody types there may be nobody yet.
    .filter(({ all }) => all > 0n);
  const scale = rows.reduce((lcm, { all }) => (lcm / gcd(lcm, all)) * all, 1n);
  const weights: PerMember<bigint> = Object.fromEntries(
    members.map((id) => [id, 0n]),
  );
  for (const { price, units, all } of rows) {
    for (const [id, count] of Object.entries(units)) {
      weights[id] = (weights[id] ?? 0n) + price * BigInt(count) * (scale / all);
    }
  }
  return weights;
}

export function splitWeights(split: Split): Weights {
  switch (split.mode) {
    case "equal":
      return equalWeights(split.members);
    case "items":
      return itemWeights(split);
    default:
      return split.values;
  }
}

function between(value: number, min: number, max: number): boolean {
  return Number.isSafeInteger(value) && value >= min && value <= max;
}

function areDistinct(ids: readonly MemberId[]): boolean {
  return ids.length > 0 && new Set(ids).size === ids.length;
}

function itemsError(members: MemberId[], items: Item[]): FieldError | null {
  const path = "split.items";
  if (
    items.length > LIMITS.items ||
    items.some(
      ({ price, units }) =>
        !between(price, 0, LIMITS.amount) ||
        Object.values(units).some((count) => !between(count, 1, LIMITS.units)),
    )
  ) {
    return { path, code: "range" };
  }
  const strangers = items.some(({ units }) =>
    Object.keys(units).some((id) => !members.includes(id)),
  );
  const priced = items.some(({ price }) => price > 0);
  return areDistinct(members) && priced && !strangers
    ? null
    : { path, code: "item_sum" };
}

/** `amount` is in the entry's currency. */
export function splitError(split: Split, amount: Minor): FieldError | null {
  if (split.mode === "items") return itemsError(split.members, split.items);
  if (split.mode === "equal") {
    return areDistinct(split.members)
      ? null
      : { path: "split.members", code: "required" };
  }
  const path = "split.values";
  const values = Object.values(split.values);
  const total = values.reduce((all, value) => all + value, 0);
  switch (split.mode) {
    case "shares":
      if (!values.every((value) => between(value, 0, LIMITS.share)))
        return { path, code: "range" };
      return total > 0 ? null : { path, code: "weight_sum" };
    case "percent":
      if (!values.every((value) => between(value, 0, 10_000)))
        return { path, code: "range" };
      return total === 10_000 ? null : { path, code: "percent_sum" };
    case "exact":
      return values.every((value) => between(value, 0, amount)) &&
        total === amount
        ? null
        : { path, code: "exact_sum" };
  }
}

/** Members who got one unit more than their exact share, for "The extra cent goes to". */
export function extraUnits(
  total: Minor,
  split: Split,
  id: EntryId,
): MemberId[] {
  const weights = splitWeights(split);
  const whole = sum(weights);
  if (whole === 0n) return [];
  return Object.entries(allocate(total, weights, seed(id)))
    .filter(
      ([member, share]) =>
        BigInt(share) > (BigInt(total) * BigInt(weights[member] ?? 0)) / whole,
    )
    .map(([member]) => member)
    .sort(byAscii);
}

/** Typed rows stay, the others share the rest equally. `left` is not 0 when nobody can take the rest. */
export function fillRest(
  total: Minor,
  typed: PerMember,
  others: MemberId[],
  turn: number,
): { values: PerMember; left: Minor } {
  const left =
    total - Object.values(typed).reduce((given, value) => given + value, 0);
  if (left < 0 || others.length === 0) {
    return {
      values: { ...Object.fromEntries(others.map((id) => [id, 0])), ...typed },
      left,
    };
  }
  return {
    values: { ...allocate(left, equalWeights(others), turn), ...typed },
    left: 0,
  };
}
