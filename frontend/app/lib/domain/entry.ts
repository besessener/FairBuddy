import type {
  Entry,
  EntryInput,
  FieldCode,
  FieldError,
  Group,
  IsoDate,
  MemberId,
  NewEntry,
  PerMember,
  Split,
} from "../client";
import { convert, isRate } from "./convert";
import { isCurrency } from "./currencyList";
import { byAscii, seed } from "./ids";
import { LIMITS } from "./limits";
import { addDays } from "./schedule";
import { allocate, splitError, splitWeights } from "./split";
import { checkText } from "./text";

const MAX_PAYERS = 50;
const FIRST_DATE = "2000-01-01";
const DAYS_AHEAD = 366;

/** What an entry does, in the group's currency: paid, shares and the change of every balance. */
export function effect(
  entry: Pick<NewEntry, "id" | "kind" | "baseAmount" | "payers" | "split">,
): {
  paid: PerMember;
  shares: PerMember;
  deltas: PerMember;
} {
  const turn = seed(entry.id);
  const paid = allocate(entry.baseAmount, entry.payers, turn);
  const shares = allocate(entry.baseAmount, splitWeights(entry.split), turn);
  const sign = entry.kind === "refund" ? -1 : 1;
  const deltas: PerMember = {};
  for (const id of new Set([...Object.keys(paid), ...Object.keys(shares)])) {
    const delta = sign * ((paid[id] ?? 0) - (shares[id] ?? 0));
    if (delta !== 0) deltas[id] = delta;
  }
  return { paid, shares, deltas };
}

function splitMembers(split: Split): MemberId[] {
  return "members" in split ? split.members : Object.keys(split.values);
}

/** Everyone an entry names, those with nothing to pay included. */
export function membersOf(
  entry: Pick<EntryInput, "payers" | "split">,
): MemberId[] {
  return [
    ...new Set([...Object.keys(entry.payers), ...splitMembers(entry.split)]),
  ];
}

/** Newest day first, and on one day what was added last. The id alone cannot tell: the first part of a recurring one is its day. */
export function byNewest(
  a: Pick<Entry, "id" | "date" | "createdAt">,
  b: Pick<Entry, "id" | "date" | "createdAt">,
): number {
  return (
    byAscii(b.date, a.date) ||
    byAscii(b.createdAt, a.createdAt) ||
    byAscii(b.id, a.id)
  );
}

export function isDate(text: string): boolean {
  if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(text)) return false;
  const time = Date.parse(text);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

function inRange(amount: number): boolean {
  return Number.isSafeInteger(amount) && amount >= 1 && amount <= LIMITS.amount;
}

function dateError(date: IsoDate, today: IsoDate): FieldCode | null {
  if (!isDate(date)) return "format";
  return date < FIRST_DATE || date > addDays(today, DAYS_AHEAD)
    ? "range"
    : null;
}

function isConverted(
  { amount, baseAmount, currency, rate }: EntryInput,
  main: string,
): boolean {
  if (currency === main) return rate === null && baseAmount === amount;
  return (
    rate === null ||
    (isRate(rate) && convert(amount, rate, currency, main) === baseAmount)
  );
}

function paysExactly({ payers, amount }: EntryInput): boolean {
  const paid = Object.values(payers);
  return (
    paid.length <= MAX_PAYERS &&
    paid.every(inRange) &&
    paid.reduce((all, value) => all + value, 0) === amount
  );
}

function shapeError(entry: EntryInput): FieldError | null {
  const { kind, category, method, payers, split } = entry;
  if (kind !== "payment") {
    if (category === null) return { path: "category", code: "payment_shape" };
    return method === null ? null : { path: "method", code: "payment_shape" };
  }
  const from = Object.keys(payers);
  const to = split.mode === "exact" ? Object.keys(split.values) : [];
  const fits =
    category === null &&
    method !== null &&
    from.length === 1 &&
    to.length === 1 &&
    from[0] !== to[0];
  return fits ? null : { path: "split", code: "payment_shape" };
}

function textErrors(entry: EntryInput): FieldError[] {
  const names =
    entry.split.mode === "items"
      ? entry.split.items.map((item) => item.name)
      : [];
  return [
    { path: "title", checked: checkText("title", entry.title) },
    { path: "note", checked: checkText("note", entry.note) },
    ...names.map((name, index) => ({
      path: `split.items.${index}.name`,
      checked: checkText("itemName", name),
    })),
  ].flatMap(({ path, checked }) =>
    "error" in checked ? [{ path, code: checked.error }] : [],
  );
}

function memberErrors(
  entry: EntryInput,
  group: Pick<Group, "members">,
  stored: EntryInput | null,
): FieldError[] {
  const known = new Set(stored ? membersOf(stored) : []);
  const errorOf = (id: MemberId): FieldCode | null => {
    const member = group.members.find((other) => other.id === id);
    if (!member) return "unknown_member";
    return member.archived && !known.has(id) ? "archived_member" : null;
  };
  const splitPath = "members" in entry.split ? "split.members" : "split.values";
  return [
    ...Object.keys(entry.payers).map((id) => ({
      path: "payers",
      code: errorOf(id),
    })),
    ...splitMembers(entry.split).map((id) => ({
      path: splitPath,
      code: errorOf(id),
    })),
  ].filter((error): error is FieldError => error.code !== null);
}

/**
 * The server's checks. Empty when it would accept the entry; `stored` is the version that is being edited.
 * What does not fit together is only reported once each field is fine by itself.
 */
export function validateEntry(
  entry: NewEntry,
  group: Pick<Group, "currency" | "members">,
  stored: Entry | null,
  today: IsoDate,
): FieldError[] {
  const single: { path: string; code: FieldCode | null }[] = [
    { path: "amount", code: inRange(entry.amount) ? null : "range" },
    { path: "baseAmount", code: inRange(entry.baseAmount) ? null : "range" },
    { path: "currency", code: isCurrency(entry.currency) ? null : "format" },
    { path: "date", code: dateError(entry.date, today) },
    ...textErrors(entry),
  ];
  const isProblem = (
    error: { path: string; code: FieldCode | null } | null,
  ): error is FieldError => Boolean(error?.code);
  const errors = single.filter(isProblem);
  if (errors.length > 0) return errors;
  return [
    paysExactly(entry)
      ? null
      : ({ path: "payers", code: "payer_sum" } as const),
    splitError(entry.split, entry.amount),
    ...memberErrors(entry, group, stored),
    shapeError(entry),
    isConverted(entry, group.currency)
      ? null
      : ({ path: "baseAmount", code: "conversion_mismatch" } as const),
  ].filter(isProblem);
}

const INPUT_FIELDS = [
  "kind",
  "title",
  "category",
  "note",
  "date",
  "amount",
  "currency",
  "rate",
  "baseAmount",
  "payers",
  "split",
  "method",
] as const satisfies readonly (keyof EntryInput)[];

/** The part of an entry that a person edits. */
export function entryInput(entry: EntryInput): EntryInput {
  return Object.fromEntries(
    INPUT_FIELDS.map((field) => [field, entry[field]]),
  ) as unknown as EntryInput;
}

/** Text that is equal for equal content: the order of keys and of members says nothing. */
function fingerprint(entry: EntryInput): string {
  return JSON.stringify(entryInput(entry), (key, value: unknown) => {
    if (key === "members") return [...(value as MemberId[])].sort();
    if (value === null || typeof value !== "object" || Array.isArray(value))
      return value;
    return Object.fromEntries(
      Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
    );
  });
}

export function sameEntry(a: EntryInput, b: EntryInput): boolean {
  return fingerprint(a) === fingerprint(b);
}
