import type {
  Entry,
  EntryInput,
  Group,
  Item,
  MemberId,
  Minor,
} from "../../lib/client";
import { membersOf } from "../../lib/domain/entry";
import { myEffect } from "../../lib/ledger";

/** Rows in the order of the group, everybody with a part in it. */
export function partsOf(
  parts: Record<MemberId, Minor>,
  group: Pick<Group, "members">,
): { id: MemberId; amount: Minor }[] {
  const order = group.members.map(({ id }) => id);
  return Object.entries(parts)
    .filter(([, amount]) => amount !== 0)
    .map(([id, amount]) => ({ id, amount }))
    .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

type EffectKey =
  | "effectNot"
  | "effectNone"
  | "lentByMe"
  | "lentToMe"
  | "backToMe"
  | "backToOthers";

/** What an entry did to my balance. Whether that is still open, only the balance says. */
export function effectOf(
  entry: Entry,
  me: MemberId,
): { key: EffectKey; amount: Minor; isGood: boolean } {
  const effect = myEffect(entry, me);
  const amount = Math.abs(effect ?? 0);
  if (amount === 0)
    return {
      ...{ amount, isGood: false },
      key: effect === null ? "effectNot" : "effectNone",
    };
  const isGood = effect! > 0;
  const isBack = entry.kind === "refund";
  const [good, bad] = isBack
    ? (["backToMe", "backToOthers"] as const)
    : (["lentByMe", "lentToMe"] as const);
  return { key: isGood ? good : bad, amount, isGood };
}

/** What the items leave open of the amount: a tip above 0, a discount below. */
export function restOf(entry: EntryInput): Minor {
  if (entry.split.mode !== "items") return 0;
  const sum = entry.split.items.reduce((total, item) => total + item.price, 0);
  return entry.amount - sum;
}

export function holdersOf(item: Item): { id: MemberId; units: number }[] {
  return Object.entries(item.units)
    .filter(([, units]) => units > 0)
    .map(([id, units]) => ({ id, units }));
}

/** An older version can be saved at once as long as everybody in it is still there. */
export function canBringBack(
  before: EntryInput,
  now: EntryInput,
  group: Pick<Group, "members">,
): boolean {
  const allowed = [
    ...group.members.filter(({ archived }) => !archived).map(({ id }) => id),
    ...membersOf(now),
  ];
  return membersOf(before).every((id) => allowed.includes(id));
}

/** Only the parts that somebody can type; an entry has more. */
export function inputOf(entry: EntryInput): EntryInput {
  const { kind, title, category, note, date, amount, currency } = entry;
  const { rate, baseAmount, payers, split, method } = entry;
  return {
    ...{ kind, title, category, note, date, amount, currency },
    ...{ rate, baseAmount, payers, split, method },
  };
}

export type DifferentField =
  | "title"
  | "kind"
  | "amount"
  | "baseAmount"
  | "date"
  | "category"
  | "payers"
  | "split"
  | "note";

/** Where two versions differ, in the order of the editor, each written by `write`. */
export function differences(
  theirs: EntryInput,
  mine: EntryInput,
  write: (field: DifferentField, version: EntryInput) => string,
): { field: DifferentField; theirs: string; mine: string }[] {
  const isForeign = theirs.currency !== mine.currency || mine.rate !== null;
  const fields: DifferentField[] = [
    "title",
    "kind",
    "amount",
    ...(isForeign || theirs.rate !== null ? (["baseAmount"] as const) : []),
    "date",
    "category",
    "payers",
    "split",
    "note",
  ];
  return fields
    .map((field) => ({
      field,
      theirs: write(field, theirs),
      mine: write(field, mine),
    }))
    .filter((row) => row.theirs !== row.mine);
}

/** The same people paid, even if the amount is another one now. */
export function samePayers(
  before: Pick<Entry, "payers"> | null,
  after: Pick<Entry, "payers">,
): boolean {
  const names = (payers: Entry["payers"]) => Object.keys(payers).sort().join();
  return before !== null && names(before.payers) === names(after.payers);
}
