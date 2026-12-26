import type {
  Category,
  CurrencyCode,
  DefaultSplit,
  Entry,
  EntryId,
  EntryInput,
  FieldCode,
  Group,
  ImageId,
  IsoDate,
  Item,
  Member,
  MemberId,
  Minor,
  PerMember,
  RateString,
  RuleId,
  RuleInterval,
  Split,
  SplitMode,
  Ulid,
} from "../client";
import { convert } from "../domain/convert";
import { exponentOf, toDecimal } from "../domain/currencies";
import { effect, membersOf, sameEntry, validateEntry } from "../domain/entry";
import { LIMITS } from "../domain/limits";
import {
  allocate,
  extraUnits,
  fillRest,
  seed,
  splitWeights,
} from "../domain/split";
import { todayLocal } from "../clock";
import { ulid } from "../ulid";
import { parseAmount, parsePercent } from "./amount";
import type { Receipt } from "./receiptText";

/** Basis points of a whole. */
const WHOLE = 10_000;
export type Separator = "." | ",";

export interface ItemDraft {
  id: string;
  name: string;
  price: string;
  /** Units per member. Empty: for everyone who takes part. */
  units: PerMember<number>;
}
export interface SplitDraft {
  mode: SplitMode;
  /** Who takes part, for equal and items. */
  members: MemberId[];
  shares: PerMember<number>;
  /** Typed rows only; the others share the rest. */
  amounts: PerMember<string>;
  /** Typed rows only; the others share the rest. */
  percents: PerMember<string>;
  items: ItemDraft[];
  /** The text of a receipt that is being pasted; gone as soon as its items are there. */
  receipt?: string | undefined;
}
type RateDraft =
  | { by: "none" }
  | { by: "service"; rate: RateString; date: IsoDate }
  /** What the bank charged, in the group's currency. */
  | { by: "hand"; base: string };
type PayersDraft =
  | { by: "one"; member: MemberId }
  /** Typed rows only. `rest` pays what is left, as long as nothing is typed there. */
  | { by: "many"; amounts: PerMember<string>; rest?: MemberId };

export interface Draft {
  id: EntryId;
  /** What its rule will be called when it repeats: the same for every try to save it. */
  ruleId: RuleId;
  /** The entry being edited. */
  stored: Entry | null;
  kind: "expense" | "refund";
  amount: string;
  currency: CurrencyCode;
  rate: RateDraft;
  title: string;
  category: Category;
  /** Picked by a person, so the title no longer decides. */
  categoryChosen: boolean;
  note: string;
  date: IsoDate;
  payers: PayersDraft;
  split: SplitDraft;
  /** Changed by a person, so a suggestion no longer decides. */
  splitChosen: boolean;
  repeat: { every: RuleInterval; end: IsoDate | null } | null;
  photo:
    | { kind: "stored"; imageId: ImageId }
    | { kind: "local"; blobId: Ulid }
    | null;
  /** Saving also makes this split the group's default. */
  remember: boolean;
}

/** In the order of the screen: the first one gets the focus. */
const FIELDS = [
  "amount",
  "rate",
  "title",
  "payers",
  "split",
  "date",
  "note",
] as const;
type ProblemField = (typeof FIELDS)[number];
export interface Problem {
  field: ProblemField;
  code: FieldCode;
}

export interface Resolved {
  /** In the entry's currency. Null: nothing usable is typed yet. */
  amount: Minor | null;
  calculated: boolean;
  /** In the group's currency. Null: no amount or no rate yet. */
  baseAmount: Minor | null;
  /** In the group's currency, what will be stored. */
  shares: PerMember;
  /** What every row of the split stands for: amounts, basis points for percent, prices for items. */
  parts: PerMember;
  /** 0 adds up, below 0 is too much. In the entry's currency, or basis points for percent. */
  left: Minor;
  /** Who paid how much, in the entry's currency. */
  payers: PerMember;
  /** What nobody has paid yet, below 0 is too much. */
  payersLeft: Minor;
  /** Who gets the odd cent. */
  extra: MemberId[];
  /** Null while something is missing. */
  input: EntryInput | null;
  /** The first one of each field, in the order of the screen. */
  problems: Problem[];
}

/** Everybody who can be named: the active people and those the stored entry already names. */
export function peopleOf(
  draft: Pick<Draft, "stored">,
  group: Pick<Group, "members">,
): Member[] {
  const named = draft.stored ? membersOf(draft.stored) : [];
  return group.members.filter(
    ({ id, archived }) => !archived || named.includes(id),
  );
}

const idsOf = (members: Member[]) => members.map(({ id }) => id);

function plain(amount: Minor, exponent: number, separator: Separator): string {
  return toDecimal(amount, exponent).replace(".", separator);
}

/** `33.33`, but `50` and not `50.00`. */
export function percentText(points: number, separator: Separator): string {
  return toDecimal(points, 2)
    .replace(/\.?0+$/, "")
    .replace(".", separator);
}

function emptySplit(members: MemberId[]): SplitDraft {
  return {
    mode: "equal",
    members,
    shares: {},
    amounts: {},
    percents: {},
    items: [],
  };
}

/** The split new expenses of this group start with. */
export function defaultSplit(
  group: Pick<Group, "members" | "defaultSplit">,
  separator: Separator = ".",
): SplitDraft {
  const { defaultSplit: split } = group;
  const members = idsOf(group.members.filter((member) => !member.archived));
  if (split.mode === "equal") return emptySplit(members);
  const values = Object.fromEntries(
    members.map((id) => [id, split.values[id] ?? 0]),
  );
  return draftOfSplit({ mode: split.mode, values }, "EUR", members, separator);
}

export function newItem(name = "", price = ""): ItemDraft {
  return { id: ulid(), name, price, units: {} };
}

export function draftOfSplit(
  split: Split,
  currency: CurrencyCode,
  people: MemberId[],
  separator: Separator,
): SplitDraft {
  const members = Object.entries(splitWeights(split))
    .filter(([, weight]) => weight > 0)
    .map(([id]) => id);
  const start = { ...emptySplit(members), mode: split.mode };
  const money = (value: Minor) => plain(value, exponentOf(currency), separator);
  const texts = (values: PerMember, textOf: (value: number) => string) =>
    Object.fromEntries(
      people.map((id) => [id, values[id] ? textOf(values[id]) : "0"]),
    );
  switch (split.mode) {
    case "equal":
      return { ...start, members: split.members };
    case "shares":
      return { ...start, shares: split.values };
    case "exact":
      return { ...start, amounts: texts(split.values, money) };
    case "percent":
      return {
        ...start,
        percents: texts(split.values, (points) =>
          percentText(points, separator),
        ),
      };
    case "items":
      return {
        ...start,
        members: split.members,
        items: split.items.map(({ name, price, units }) => ({
          ...newItem(name, money(price)),
          units,
        })),
      };
  }
}

export function newDraft(
  group: Group,
  today: IsoDate,
  lastCurrency: CurrencyCode | null = null,
  separator: Separator = ".",
): Draft {
  return {
    id: ulid(),
    ruleId: ulid(),
    stored: null,
    kind: "expense",
    amount: "",
    currency: lastCurrency ?? group.currency,
    rate: { by: "none" },
    title: "",
    category: "other",
    categoryChosen: false,
    note: "",
    date: today,
    payers: { by: "one", member: group.me },
    split: defaultSplit(group, separator),
    splitChosen: false,
    repeat: null,
    photo: null,
    remember: false,
  };
}

function rateOf(entry: EntryInput, main: CurrencyCode, separator: Separator) {
  const { currency, rate, date, baseAmount } = entry;
  if (currency === main) return { by: "none" } as const;
  return rate
    ? ({ by: "service", rate, date } as const)
    : ({
        by: "hand",
        base: plain(baseAmount, exponentOf(main), separator),
      } as const);
}

function payersOf(entry: EntryInput, separator: Separator): PayersDraft {
  const paid = Object.entries(entry.payers);
  const [first] = paid;
  if (first && paid.length === 1) return { by: "one", member: first[0] };
  const text = (amount: Minor) =>
    plain(amount, exponentOf(entry.currency), separator);
  return {
    by: "many",
    amounts: Object.fromEntries(paid.map(([id, sum]) => [id, text(sum)])),
  };
}

/** The entry as the editor shows it. `input` replaces its content, to bring an older version back. */
export function draftOf(
  entry: Entry,
  group: Group,
  separator: Separator = ".",
  input: EntryInput = entry,
): Draft {
  const people = idsOf(peopleOf({ stored: entry }, group));
  return {
    id: entry.id,
    ruleId: ulid(),
    stored: entry,
    kind: input.kind === "refund" ? "refund" : "expense",
    amount: plain(input.amount, exponentOf(input.currency), separator),
    currency: input.currency,
    rate: rateOf(input, group.currency, separator),
    title: input.title,
    category: input.category ?? "other",
    categoryChosen: true,
    note: input.note,
    date: input.date,
    payers: payersOf(input, separator),
    split: draftOfSplit(input.split, input.currency, people, separator),
    splitChosen: true,
    repeat: null,
    photo: entry.imageId ? { kind: "stored", imageId: entry.imageId } : null,
    remember: false,
  };
}

/** A new expense like an earlier one, today. People who have left are not in it. */
export function copyOf(
  entry: Entry,
  group: Group,
  today: IsoDate,
  separator: Separator = ".",
): Draft {
  const copy = draftOf(entry, group, separator);
  const active = idsOf(group.members.filter((member) => !member.archived));
  const only = <V>(values: PerMember<V>) =>
    Object.fromEntries(
      Object.entries(values).filter(([id]) => active.includes(id)),
    );
  const { split, payers } = copy;
  const members = split.members.filter((id) => active.includes(id));
  const paid =
    payers.by === "one" ? [payers.member] : Object.keys(payers.amounts);
  return {
    ...copy,
    id: ulid(),
    stored: null,
    date: today,
    // Today has a rate of its own.
    rate: { by: "none" },
    photo: null,
    payers: paid.every((id) => active.includes(id))
      ? payers
      : { by: "one", member: group.me },
    split: {
      ...split,
      members: members.length > 0 ? members : active,
      shares: only(split.shares),
      amounts: only(split.amounts),
      percents: only(split.percents),
      items: split.items.map((item) => ({ ...item, units: only(item.units) })),
    },
  };
}

/** After "Save and new": the next expense starts with the same day, payer, currency, category and split. */
export function nextDraft(
  draft: Draft,
  group: Group,
  separator: Separator = ".",
): Draft {
  const { date, currency, rate, category, categoryChosen, payers } = draft;
  // Typed amounts belong to one expense only.
  const isFixed = draft.split.mode === "exact" || draft.split.mode === "items";
  const { split, splitChosen } = isFixed
    ? withMode(draft, "equal", group, separator)
    : draft;
  return {
    ...newDraft(group, date, currency, separator),
    rate: rate.by === "hand" ? { by: "none" } : rate,
    category,
    categoryChosen,
    payers: payers.by === "one" ? payers : { by: "one", member: group.me },
    split,
    splitChosen,
  };
}

// ---------------------------------------------------------------- reading what is typed

const isZero = (text: string) => /^\s*(?=[.,]?0)0*[.,]?0*\s*$/.test(text);

/** An amount that may be 0. Null: cannot be read. */
export function parsePart(text: string, currency: CurrencyCode): Minor | null {
  if (isZero(text)) return 0;
  const parsed = parseAmount(text, currency);
  return "minor" in parsed ? parsed.minor : null;
}

/** Typed rows of the people who can be named. What cannot be read counts as 0. */
function typedParts(
  texts: PerMember<string>,
  people: MemberId[],
  read: (text: string) => number | null,
): { typed: PerMember; others: MemberId[]; unreadable: boolean } {
  const typed: PerMember = {};
  let unreadable = false;
  for (const id of people) {
    const text = texts[id]?.trim();
    if (!text) continue;
    const value = read(text);
    if (value === null) unreadable = true;
    typed[id] = value ?? 0;
  }
  return { typed, others: people.filter((id) => !(id in typed)), unreadable };
}

const withoutZeros = (values: PerMember) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value > 0));

const sumOf = (values: PerMember) =>
  Object.values(values).reduce((sum, value) => sum + value, 0);

/** Not one of the empty lines that wait to be typed into. */
export const isUsed = ({ name, price }: ItemDraft) =>
  name.trim() !== "" || price.trim() !== "";

/** Whether there is text of a receipt that nobody has made items of. */
export function hasReceipt({ receipt = "" }: SplitDraft): boolean {
  return receipt.trim() !== "";
}

/** Price of a line; an empty one counts as nothing. */
function priceOf(item: ItemDraft, currency: CurrencyCode): Minor | null {
  return item.price.trim() === "" ? 0 : parsePart(item.price, currency);
}

export function itemsSum(draft: Pick<Draft, "split" | "currency">): Minor {
  return draft.split.items.reduce(
    (sum, item) => sum + (priceOf(item, draft.currency) ?? 0),
    0,
  );
}

/** Total minus items: a tip or tax above 0, a discount below. */
export function itemsRest(
  draft: Pick<Draft, "split" | "currency">,
  amount: Minor | null,
): Minor {
  return amount === null ? 0 : amount - itemsSum(draft);
}

const MUCH = 1.3;

/** Far more than the total: lines that are no items, such as sums and taxes. */
export function hasTooManyItems(
  draft: Pick<Draft, "split" | "currency">,
  amount: Minor | null,
): boolean {
  return (
    draft.split.mode === "items" &&
    amount !== null &&
    itemsSum(draft) > amount * MUCH
  );
}

interface Parts {
  split: Split;
  parts: PerMember;
  left: Minor;
  unreadable: boolean;
}

function splitOf(draft: Draft, amount: Minor, people: MemberId[]): Parts {
  const { split, id, currency } = draft;
  const only = <V>(values: PerMember<V>) =>
    Object.fromEntries(
      Object.entries(values).filter(([member]) => people.includes(member)),
    );
  const fill = (
    texts: PerMember<string>,
    total: number,
    read: (text: string) => number | null,
  ) => {
    const { typed, others, unreadable } = typedParts(texts, people, read);
    const { values, left } = fillRest(total, typed, others, seed(id));
    return { parts: values, left, unreadable };
  };
  switch (split.mode) {
    case "equal":
      return {
        split: { mode: "equal", members: split.members },
        parts: {},
        left: 0,
        unreadable: false,
      };
    case "shares": {
      const values = withoutZeros(only(split.shares));
      return {
        split: { mode: "shares", values },
        parts: values,
        left: 0,
        unreadable: false,
      };
    }
    case "exact": {
      const read = (text: string) => parsePart(text, currency);
      const filled = fill(split.amounts, amount, read);
      const values = withoutZeros(filled.parts);
      return { split: { mode: "exact", values }, ...filled };
    }
    case "percent": {
      const filled = fill(split.percents, WHOLE, parsePercent);
      const values = withoutZeros(filled.parts);
      return { split: { mode: "percent", values }, ...filled };
    }
    case "items": {
      const used = split.items.filter(isUsed);
      const items: Item[] = used.map((item) => ({
        name: item.name.trim(),
        price: priceOf(item, currency) ?? 0,
        units: item.units,
      }));
      return {
        split: { mode: "items", members: split.members, items },
        parts: {},
        left: 0,
        unreadable:
          hasReceipt(split) ||
          used.some(
            (item) =>
              item.price.trim() === "" || priceOf(item, currency) === null,
          ),
      };
    }
  }
}

function resolvePayers(
  { payers, currency }: Draft,
  amount: Minor,
  people: MemberId[],
): { paid: PerMember; left: Minor; unreadable: boolean } {
  if (payers.by === "one")
    return { paid: { [payers.member]: amount }, left: 0, unreadable: false };
  const { typed, others, unreadable } = typedParts(
    payers.amounts,
    people,
    (text) => parsePart(text, currency),
  );
  const left = amount - sumOf(typed);
  const rest = restPayer(payers, others);
  if (!rest || left < 0) return { paid: withoutZeros(typed), left, unreadable };
  return {
    paid: withoutZeros({ ...typed, [rest]: left }),
    left: 0,
    unreadable,
  };
}

/** Who pays what is left: the one who paid alone before, else the only one without an amount. */
function restPayer(
  payers: Extract<PayersDraft, { by: "many" }>,
  others: MemberId[],
): MemberId | undefined {
  if (payers.rest && others.includes(payers.rest)) return payers.rest;
  return others.length === 1 ? others[0] : undefined;
}

function resolveBase(
  { currency, rate }: Draft,
  main: CurrencyCode,
  amount: Minor,
): Minor | null {
  if (currency === main) return amount;
  if (rate.by === "service") return convert(amount, rate.rate, currency, main);
  return rate.by === "hand" ? parsePart(rate.base, main) || null : null;
}

/** The field of the screen a path of the server's checks belongs to. */
function fieldOf(path: string, isForeign: boolean): ProblemField {
  if (path === "baseAmount") return isForeign ? "rate" : "amount";
  const [field = ""] = path.split(".");
  return FIELDS.find((name) => name === field) ?? "amount";
}

const AMOUNT_CODES = {
  empty: "required",
  syntax: "format",
  range: "range",
} as const satisfies Record<string, FieldCode>;

/** Everything the screen shows about a draft, and the entry it would save. */
export function resolve(
  draft: Draft,
  group: Pick<Group, "currency" | "members">,
  today: IsoDate = todayLocal(),
): Resolved {
  const { currency, split: rows } = draft;
  const people = idsOf(peopleOf(draft, group));
  const parsed = parseAmount(draft.amount, currency);
  const fromItems = rows.mode === "items" ? itemsSum(draft) : 0;
  const isEmpty = "error" in parsed && parsed.error === "empty";
  const amount =
    "minor" in parsed
      ? parsed.minor
      : isEmpty && fromItems > 0
        ? fromItems
        : null;
  const { split, parts, left, unreadable } = splitOf(
    draft,
    amount ?? 0,
    people,
  );
  const paying = resolvePayers(draft, amount ?? 0, people);
  const baseAmount =
    amount === null ? null : resolveBase(draft, group.currency, amount);

  const input: EntryInput = {
    kind: draft.kind,
    title: draft.title.trim(),
    category: draft.category,
    note: draft.note.trim(),
    date: draft.date,
    amount: amount ?? 0,
    currency,
    rate:
      currency !== group.currency && draft.rate.by === "service"
        ? draft.rate.rate
        : null,
    baseAmount: baseAmount ?? 0,
    payers: paying.paid,
    split,
    method: null,
  };
  const found: Problem[] = validateEntry(
    { ...input, id: draft.id },
    group,
    draft.stored,
    today,
  ).map(({ path, code }) => ({
    field: fieldOf(path, currency !== group.currency),
    code,
  }));
  // The items may well be right, only nobody shares them.
  if (split.mode === "items" && split.members.length === 0)
    found.unshift({ field: "split", code: "required" });
  if (unreadable) found.unshift({ field: "split", code: "format" });
  if (paying.unreadable) found.unshift({ field: "payers", code: "format" });
  if (amount === null && "error" in parsed)
    found.unshift({ field: "amount", code: AMOUNT_CODES[parsed.error] });
  const problems = FIELDS.flatMap((field) => {
    if (field === "rate" && amount === null) return [];
    return found.find((problem) => problem.field === field) ?? [];
  });

  const canShare =
    baseAmount !== null &&
    left === 0 &&
    Object.values(splitWeights(split)).some((weight) => weight > 0);
  const id = draft.id;
  return {
    amount,
    calculated: "minor" in parsed && parsed.calculated,
    baseAmount,
    shares: canShare ? allocate(baseAmount, splitWeights(split), seed(id)) : {},
    parts,
    left: amount === null && split.mode === "exact" ? 0 : left,
    payers: paying.paid,
    payersLeft: amount === null ? 0 : paying.left,
    extra: canShare ? extraUnits(baseAmount, split, id) : [],
    input: problems.length === 0 ? input : null,
    problems,
  };
}

/** What saving does to my balance, and what I have to carry. */
export function resultFor(
  me: MemberId,
  id: EntryId,
  input: EntryInput,
): { effect: Minor; share: Minor } {
  const { deltas, shares } = effect({ ...input, id });
  return { effect: deltas[me] ?? 0, share: shares[me] ?? 0 };
}

// ---------------------------------------------------------------- changing the split

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

/** Who has a part in the split as it stands. */
export function participants(
  draft: Draft,
  group: Pick<Group, "members">,
): MemberId[] {
  const people = idsOf(peopleOf(draft, group));
  const { split } = draft;
  const isIn = (id: MemberId): boolean => {
    switch (split.mode) {
      case "equal":
      case "items":
        return split.members.includes(id);
      case "shares":
        return (split.shares[id] ?? 0) > 0;
      case "exact":
        return !isZero(split.amounts[id] ?? "");
      case "percent":
        return !isZero(split.percents[id] ?? "");
    }
  };
  return people.filter(isIn);
}

/** What somebody typed, in the ways to split that leave rows open. */
function typedIn({ mode, amounts, percents }: SplitDraft) {
  if (mode === "exact") return amounts;
  return mode === "percent" ? percents : null;
}

/** How the amount is divided at the moment, in whole numbers. Null: nothing but "equally". */
function weightsNow(draft: Draft, group: Group): PerMember | null {
  const { amount, left, parts } = resolve(draft, group);
  const { mode } = draft.split;
  const members = participants(draft, group);
  const typed = typedIn(draft.split);
  if (left !== 0 || mode === "equal") return null;
  // Only the odd cent makes the rows differ then.
  if (typed && !members.some((id) => typed[id])) return null;
  const weights =
    mode === "items"
      ? splitWeights(splitOf(draft, 0, idsOf(peopleOf(draft, group))).split)
      : parts;
  // With equal parts nothing needs to be fixed. Somebody who takes part with nothing is a difference.
  if (new Set(members.map((id) => weights[id] ?? 0)).size < 2) return null;
  return mode === "items"
    ? allocate(amount ?? WHOLE, weights, seed(draft.id))
    : parts;
}

/** Another way to split, starting with what the present one comes to. */
export function withMode(
  draft: Draft,
  mode: SplitMode,
  group: Group,
  separator: Separator = ".",
): Draft {
  if (mode === draft.split.mode) return draft;
  const people = idsOf(peopleOf(draft, group));
  const members = participants(draft, group);
  const weights = weightsNow(draft, group);
  const { amount } = resolve(draft, group);
  const typed =
    mode === "exact" || mode === "percent" ? typedIn(draft.split) : null;
  // Between amounts and percent, what was open stays open.
  const known = typed ? members.filter((id) => typed[id]) : members;
  // Never all of them, so that one row still takes what changes.
  const fixed = !weights
    ? []
    : known.length < members.length
      ? known
      : members.slice(0, -1);
  const texts = (total: number | null, textOf: (value: number) => string) => {
    const values =
      weights && total ? allocate(total, weights, seed(draft.id)) : {};
    return Object.fromEntries([
      ...people.filter((id) => !members.includes(id)).map((id) => [id, "0"]),
      ...fixed
        .filter((id) => values[id] !== undefined)
        .map((id) => [id, values[id] ? textOf(values[id]) : "0"]),
    ]) as PerMember<string>;
  };
  const { items } = draft.split;
  const split: SplitDraft = {
    ...emptySplit(members),
    mode,
    items: mode === "items" && items.length === 0 ? [newItem()] : items,
  };
  switch (mode) {
    case "equal":
    case "items":
      return { ...draft, split };
    case "shares":
      return {
        ...draft,
        split: { ...split, shares: smallShares(people, members, weights) },
      };
    case "exact": {
      const digits = exponentOf(draft.currency);
      const text = (value: number) => plain(value, digits, separator);
      return { ...draft, split: { ...split, amounts: texts(amount, text) } };
    }
    case "percent": {
      const text = (value: number) => percentText(value, separator);
      return { ...draft, split: { ...split, percents: texts(WHOLE, text) } };
    }
  }
}

/** 50, 25 and 25 % are 2, 1 and 1 shares; what has no small ratio starts with 1 each. */
function smallShares(
  people: MemberId[],
  members: MemberId[],
  weights: PerMember | null,
): PerMember {
  const divisor = Object.values(weights ?? {}).reduce(gcd, 0);
  const small = members.map((id) => (weights?.[id] ?? 0) / (divisor || 1));
  const fits = divisor > 0 && small.every((share) => share <= LIMITS.share);
  return Object.fromEntries(
    people.map((id) => {
      const index = members.indexOf(id);
      return [id, index < 0 ? 0 : fits ? (small[index] ?? 0) : 1];
    }),
  );
}

/** Takes a person out of the split, or in again. */
export function toggled(draft: Draft, member: MemberId, group: Group): Draft {
  const { split } = draft;
  const isIn = participants(draft, group).includes(member);
  const type = (texts: PerMember<string>) => {
    const next = { ...texts };
    if (isIn) next[member] = "0";
    else delete next[member];
    return next;
  };
  switch (split.mode) {
    case "equal":
    case "items": {
      const members = idsOf(peopleOf(draft, group)).filter((id) =>
        id === member ? !isIn : split.members.includes(id),
      );
      const items = split.items.map((item) =>
        isIn ? withUnits(item, member, 0) : item,
      );
      return { ...draft, split: { ...split, members, items } };
    }
    case "shares": {
      const shares = { ...split.shares, [member]: isIn ? 0 : 1 };
      return { ...draft, split: { ...split, shares } };
    }
    case "exact":
      return { ...draft, split: { ...split, amounts: type(split.amounts) } };
    case "percent":
      return { ...draft, split: { ...split, percents: type(split.percents) } };
  }
}

/** What somebody typed in a row of amounts or percent; an empty text releases the row. */
export function withPart(
  texts: PerMember<string>,
  member: MemberId,
  text: string,
): PerMember<string> {
  const next = { ...texts, [member]: text };
  if (text === "") delete next[member];
  return next;
}

/** Adds what is left to everybody who takes part, in equal parts. */
export function spreadRest(
  draft: Draft,
  group: Group,
  separator: Separator = ".",
): Draft {
  const { left, parts } = resolve(draft, group);
  const members = participants(draft, group);
  const { split } = draft;
  const isPercent = split.mode === "percent";
  if (left <= 0 || members.length === 0) return draft;
  const more = allocate(
    left,
    Object.fromEntries(members.map((id) => [id, 1])),
    seed(draft.id),
  );
  const texts = Object.fromEntries(
    Object.entries(parts).map(([id, part]) => {
      const value = part + (more[id] ?? 0);
      return [
        id,
        isPercent
          ? percentText(value, separator)
          : plain(value, exponentOf(draft.currency), separator),
      ];
    }),
  );
  return {
    ...draft,
    split: { ...split, [isPercent ? "percents" : "amounts"]: texts },
  };
}

/** What "Use this split for new expenses here" would save. Null: nothing new, or it cannot be a default. */
export function asDefault(
  draft: Draft,
  resolved: Resolved,
  group: Group,
): DefaultSplit | null {
  const active = idsOf(group.members.filter((member) => !member.archived));
  const values = Object.fromEntries(
    active.map((id) => [id, resolved.parts[id] ?? 0]),
  );
  const { mode, members } = draft.split;
  const isWhole = resolved.left === 0 && sumOf(values) > 0;
  const next: DefaultSplit | null =
    mode === "equal"
      ? active.every((id) => members.includes(id))
        ? { mode }
        : null
      : (mode === "shares" || mode === "percent") && isWhole
        ? { mode, values }
        : null;
  if (!next || (mode === "percent" && sumOf(values) !== WHOLE)) return null;
  const { defaultSplit: old } = group;
  const isSame =
    old.mode === next.mode &&
    (old.mode === "equal" ||
      active.every((id) => (old.values[id] ?? 0) === values[id]));
  return isSame ? null : next;
}

// ---------------------------------------------------------------- items

/** The number of units somebody had of an item; 0 takes the person off it. */
export function withUnits(
  item: ItemDraft,
  member: MemberId,
  count: number,
): ItemDraft {
  const units = { ...item.units, [member]: count };
  if (count === 0) delete units[member];
  return { ...item, units };
}

/** A tap on an item while a person is picked. Null: it is shared, so the units have to be asked for. */
export function tapItem(item: ItemDraft, member: MemberId): ItemDraft | null {
  if (!(member in item.units)) return withUnits(item, member, 1);
  return Object.keys(item.units).length === 1
    ? withUnits(item, member, 0)
    : null;
}

/** The items of a pasted receipt after the ones that are there. Its total counts unless one is typed. */
export function withReceipt(
  draft: Draft,
  { items, total }: Receipt,
  separator: Separator = ".",
): Draft {
  const { split, amount, currency } = draft;
  const text = (value: Minor) => plain(value, exponentOf(currency), separator);
  const all = [
    ...split.items.filter(isUsed),
    ...items.map(({ name, price }) =>
      newItem(name, text(parsePart(price, currency) ?? 0)),
    ),
  ];
  const isTotal = amount.trim() === "" && total !== null;
  return {
    ...draft,
    amount: isTotal ? text(total) : amount,
    split: {
      ...split,
      items: all.slice(0, LIMITS.items),
      receipt: undefined,
    },
  };
}

// ---------------------------------------------------------------- keeping drafts

/** Whether somebody has typed something worth keeping. */
export function hasContent(draft: Draft): boolean {
  const { amount, title, note, photo, split } = draft;
  return Boolean(
    amount.trim() ||
    title.trim() ||
    note.trim() ||
    photo ||
    hasReceipt(split) ||
    split.items.some(isUsed),
  );
}

/** Whether saving would change anything. */
export function isChanged(draft: Draft, resolved: Resolved): boolean {
  const { stored, photo, repeat, remember } = draft;
  if (!stored) return hasContent(draft);
  const imageId = photo?.kind === "stored" ? photo.imageId : null;
  return Boolean(
    photo?.kind === "local" ||
    imageId !== stored.imageId ||
    repeat ||
    remember ||
    !resolved.input ||
    !sameEntry(resolved.input, stored),
  );
}

/** What is asked for "Only this one" or "This and all future": the note and the date belong to one entry. */
export function changesRule(draft: Draft, resolved: Resolved): boolean {
  const { stored } = draft;
  const { input } = resolved;
  if (!stored?.ruleId || !input) return false;
  const { date, note } = stored;
  return !sameEntry({ ...input, date, note }, stored);
}

/** What a new expense takes along into another group: everything but the people. */
export function forOtherGroup(
  draft: Draft,
  group: Pick<Group, "currency">,
): Partial<Draft> {
  const { amount, currency, title, category, categoryChosen } = draft;
  const { kind, note, date, photo } = draft;
  return {
    ...{ amount, title, category, categoryChosen, kind, note, date, photo },
    ...(currency !== group.currency && { currency }),
  };
}

/** A draft on the device. */
export interface KeptDraft {
  draft: Draft;
  /** Left on purpose, so it is offered and not simply continued. */
  closed: boolean;
  /** Milliseconds since 1970. */
  at: number;
}

const STILL_OPEN_MS = 10 * 60_000;

/** After a reload somebody goes on at once; later, or after closing, the draft is only offered. */
export function goesOn({ closed, at }: KeptDraft, now: number): boolean {
  return !closed && now - at < STILL_OPEN_MS;
}
