import type { MemberId, PerMember, Transfer } from "../client";
import { byAscii } from "./ids";

/** More open balances than this are settled greedily, because the exact search doubles with each one. */
const EXACT_LIMIT = 12;

type Balance = [MemberId, number];

function greedy(balances: Balance[]): Transfer[] {
  const out: Transfer[] = [];
  let left = balances;
  for (;;) {
    const [to, credit] = left.reduce((best, next) =>
      next[1] > best[1] ? next : best,
    );
    const [from, debt] = left.reduce((best, next) =>
      next[1] < best[1] ? next : best,
    );
    const amount = Math.min(credit, -debt);
    // Also ends when the balances do not add up to 0; a page must never hang.
    if (amount <= 0) return out;
    out.push({ from, to, amount });
    left = left.map(([id, value]) => [
      id,
      id === to ? value - amount : id === from ? value + amount : value,
    ]);
  }
}

/** Splits the balances into as many groups as possible that each add up to 0. */
function groupsOfZero(balances: Balance[]): Balance[][] {
  const full = 2 ** balances.length - 1;
  const total = [0];
  const best = [0];
  const at = (list: number[], mask: number) => list[mask] as number;
  for (let mask = 1; mask <= full; mask++) {
    let inner = 0;
    let sum = 0;
    balances.forEach(([, value], k) => {
      if (!(mask & (1 << k))) return;
      inner = Math.max(inner, at(best, mask ^ (1 << k)));
      sum += value;
    });
    total.push(sum);
    best.push(inner + (sum === 0 ? 1 : 0));
  }
  const groups: Balance[][] = [];
  let part: Balance[] = [];
  let mask = full;
  while (mask) {
    const want = at(best, mask) - (at(total, mask) === 0 ? 1 : 0);
    const k = balances.findIndex(
      (_, bit) => mask & (1 << bit) && at(best, mask ^ (1 << bit)) === want,
    );
    part.push(balances[k] as Balance);
    mask ^= 1 << k;
    if (at(total, mask) === 0) {
      groups.push(part.sort(([a], [b]) => byAscii(a, b)));
      part = [];
    }
  }
  return groups;
}

/** Fewest payments that bring every balance to 0, largest first. */
export function transfers(balances: PerMember): Transfer[] {
  let open = Object.entries(balances)
    .filter(([, value]) => value !== 0)
    .sort(([a], [b]) => byAscii(a, b));
  const out: Transfer[] = [];
  for (const [from, debt] of open.filter(([, value]) => value < 0)) {
    const to = open.find(([, value]) => value === -debt)?.[0];
    if (to === undefined) continue;
    out.push({ from, to, amount: -debt });
    open = open.filter(([id]) => id !== from && id !== to);
  }
  const groups = open.length > EXACT_LIMIT ? [open] : groupsOfZero(open);
  out.push(...groups.flatMap(greedy));
  return out.sort(
    (a, b) =>
      b.amount - a.amount || byAscii(a.from, b.from) || byAscii(a.to, b.to),
  );
}
