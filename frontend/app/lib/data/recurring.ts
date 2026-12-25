import type {
  Entry,
  EntryInput,
  FieldError,
  Group,
  IsoDate,
  MemberId,
  PerMember,
  Rule,
  RuleInput,
  RuleInterval,
  RuleTemplate,
  Split,
} from "../client";
import { isDate, membersOf, sameEntry, validateEntry } from "../domain/entry";
import { addDays, occurrence } from "../domain/schedule";
import { allocate } from "../domain/split";

/** How far a rule can reach into the past. */
export const DAYS_BACK = 366;
const DAY_MS = 86_400_000;
const PERCENT = 10_000;

interface Schedule {
  start: IsoDate;
  every: RuleInterval;
  end: IsoDate | null;
}

/** The first occurrence on or after a day, or null when the rule has ended by then. */
export function nextDue(
  { start, every, end }: Schedule,
  notBefore: IsoDate,
): { number: number; day: IsoDate } | null {
  const part = (date: IsoDate, from: number, to: number) =>
    Number(date.slice(from, to));
  const years = part(notBefore, 0, 4) - part(start, 0, 4);
  const months = years * 12 + part(notBefore, 5, 7) - part(start, 5, 7);
  const days = (Date.parse(notBefore) - Date.parse(start)) / DAY_MS;
  const about = { week: Math.floor(days / 7), month: months, year: years };
  let number = Math.max(0, about[every]);
  if (occurrence(start, every, number) < notBefore) number += 1;
  const day = occurrence(start, every, number);
  return end && day > end ? null : { number, day };
}

export function dayAfter(date: IsoDate): IsoDate {
  return addDays(date, 1);
}

/** The expense a rule creates on a day. */
export function entryOfTemplate(
  template: RuleTemplate,
  currency: string,
  date: IsoDate,
): EntryInput {
  const { amount } = template;
  return {
    ...template,
    kind: "expense",
    date,
    currency,
    rate: null,
    baseAmount: amount,
    method: null,
  };
}

export function sameTemplate(a: RuleTemplate, b: RuleTemplate): boolean {
  const entry = (template: RuleTemplate) => entryOfTemplate(template, "", "");
  return sameEntry(entry(a), entry(b));
}

/** Whether a rule says the same, whatever it has created. One that has ended is only waiting for a new last day. */
export function sameRule(a: Rule, b: Rule): boolean {
  const isPaused = ({ status }: Rule) => status === "paused";
  return (
    a.every === b.every &&
    a.start === b.start &&
    a.end === b.end &&
    isPaused(a) === isPaused(b) &&
    sameTemplate(a.template, b.template)
  );
}

export function validateRule(
  rule: Pick<RuleInput, "id" | "start" | "end" | "from" | "template">,
  group: Group,
  stored: Rule | null,
  today: IsoDate,
): FieldError[] {
  const { id, start, end, template } = rule;
  const errors: FieldError[] = [];
  const dates = { start, end, from: rule.from ?? null };
  for (const [path, date] of Object.entries(dates)) {
    if (date !== null && !isDate(date)) errors.push({ path, code: "format" });
  }
  if (errors.length > 0) return errors;
  if (end && end < start) errors.push({ path: "end", code: "range" });
  if (!stored && (rule.from ?? start) < addDays(today, -DAYS_BACK)) {
    errors.push({ path: "from", code: "range" });
  }
  const entry = (of: RuleTemplate) => ({
    ...entryOfTemplate(of, group.currency, today),
    id,
  });
  // Only the names in it count: archived members may stay.
  const known = stored && (entry(stored.template) as unknown as Entry);
  const wrong = validateEntry(entry(template), group, known, today);
  return [
    ...errors,
    ...wrong
      .filter(({ path }) => path !== "baseAmount")
      .map(({ path, code }) => ({ path: `template.${path}`, code })),
  ];
}

function only(values: PerMember<number>, active: MemberId[]) {
  return Object.fromEntries(
    Object.entries(values).filter(([id]) => active.includes(id)),
  );
}

function splitFor(
  split: Split,
  amount: number,
  active: MemberId[],
): Split | null {
  if (split.mode === "equal" || split.mode === "items") {
    const members = split.members.filter((id) => active.includes(id));
    if (members.length === 0) return null;
    if (split.mode === "equal") return { mode: "equal", members };
    // An item whose people are all gone ends up without units, so it counts for everyone.
    const items = split.items.map((item) => ({
      ...item,
      units: only(item.units, active),
    }));
    return { mode: "items", members, items };
  }
  const values = only(split.values, active);
  if (!Object.values(values).some((value) => value > 0)) return null;
  if (split.mode === "shares") return { mode: "shares", values };
  const total = split.mode === "exact" ? amount : PERCENT;
  return { mode: split.mode, values: allocate(total, values, 0) };
}

/** Leaves out everybody who is archived or gone, or says why the rule has to pause. */
export function templateFor(
  template: RuleTemplate,
  active: MemberId[],
): RuleTemplate | "payer_left" | "nobody_left" {
  const payers = only(template.payers, active);
  if (Object.keys(payers).length === 0) return "payer_left";
  const split = splitFor(template.split, template.amount, active);
  if (!split) return "nobody_left";
  return { ...template, payers: allocate(template.amount, payers, 0), split };
}

/**
 * A person can be deleted while a template still names them, at least in older data. Then it means the others. Null:
 * nobody is left who pays or takes part.
 */
export function withoutGone(
  template: RuleTemplate,
  members: MemberId[],
): RuleTemplate | null {
  if (membersOf(template).every((id) => members.includes(id))) return template;
  const rest = templateFor(template, members);
  return typeof rest === "string" ? null : rest;
}
