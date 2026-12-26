import type {
  Actor,
  Entry,
  Group,
  GroupId,
  IsoDate,
  Rule,
  RuleId,
  RuleInput,
  RuleTemplate,
} from "../client";
import { now, todayUtc } from "../clock";
import { byAscii } from "../domain/ids";
import { LIMITS } from "../domain/limits";
import { addDays, occurrenceId } from "../domain/schedule";
import { ulid } from "../ulid";
import type { Transaction } from "./database";
import {
  dayAfter,
  entryOfTemplate,
  nextDue,
  templateFor,
  validateRule,
  withoutGone,
} from "./recurring";
import { countEntry, isoTime, me, newEntry, record } from "./rules";
import { clean, invalid } from "./trialChecks";
import { isActive, type OpenGroup, type RuleRow } from "./trialGroup";

const MAX_DUE = 24;

export async function rulesOf(
  transaction: Transaction,
  group: GroupId,
): Promise<RuleRow[]> {
  return transaction.all<RuleRow>("rules", group);
}

/** Without people who do not exist any more, so that the rule can be changed and moved. */
export function withoutGoneIn(row: RuleRow, { members }: Group): RuleRow {
  const { rule } = row;
  const all = members.map(({ id }) => id);
  const template = withoutGone(rule.template, all) ?? rule.template;
  return template === rule.template
    ? row
    : { ...row, rule: { ...rule, template } };
}

export function putRule(transaction: Transaction, row: RuleRow): void {
  transaction.put("rules", [row.groupId, row.rule.id], row);
}

/** Creates one occurrence, unless it exists, and moves the rule on. `by`: whoever has just added the rule. */
export async function createDue(
  open: OpenGroup,
  transaction: Transaction,
  row: RuleRow,
  due: IsoDate,
  by: Actor | null = null,
): Promise<RuleRow> {
  const { rule } = row;
  const { group } = open;
  const active = group.members.filter(isActive).map(({ id }) => id);
  const template = templateFor(rule.template, active);
  if (typeof template === "string") {
    const paused: Rule = {
      ...rule,
      status: "paused",
      reason: template,
      version: rule.version + 1,
    };
    const at = isoTime(now());
    open.group = { ...record(group, at), version: group.version + 1 };
    open.tell(ulid(), "rule.paused", null, { rule: paused });
    return { ...row, rule: paused };
  }
  const { number } = nextDue(rule, due) as { number: number };
  const id = occurrenceId(rule.id, number, due);
  if (!(await open.liveOrDeleted(id))) {
    const input = entryOfTemplate(template, group.currency, due);
    const at = isoTime(now());
    const entry: Entry = {
      ...newEntry(input, id, group, at),
      createdBy: by,
      ruleId: rule.id,
    };
    open.group = record(countEntry(group, null, entry), at);
    open.use(null, entry);
    open.putEntry(entry);
    open.tell(ulid(), "entry.created", by, { entry });
  }
  const next = nextDue(rule, dayAfter(due))?.day ?? null;
  const status = next ? rule.status : "ended";
  return { ...row, last: due, rule: { ...rule, next, status } };
}

/**
 * Oldest first, at most 24 at a time; the rest comes with the next read. What `added`, a new rule, creates at once is
 * made by me.
 */
export async function createAllDue(
  open: OpenGroup,
  transaction: Transaction,
  added?: RuleId,
): Promise<void> {
  const rows = await rulesOf(transaction, open.id);
  for (let count = 0; count < MAX_DUE; count++) {
    const due = rows
      .filter(({ rule }) => rule.status === "active" && rule.next)
      .sort((a, b) => byAscii(a.rule.next ?? "", b.rule.next ?? ""))[0];
    const day = due?.rule.next;
    if (!due || !day || day > todayUtc()) return;
    const by = due.rule.id === added ? me(open.group) : null;
    const next = await createDue(open, transaction, due, day, by);
    rows[rows.indexOf(due)] = next;
    putRule(transaction, next);
  }
}

export function checkRule(
  rule: Parameters<typeof validateRule>[0],
  group: Group,
  stored: Rule | null,
): RuleTemplate {
  const errors = validateRule(rule, group, stored, todayUtc());
  if (errors.length > 0) throw invalid(errors);
  return clean(rule.template);
}

export function newRule(groupId: GroupId, input: RuleInput): RuleRow {
  const { id, every, start, end, from = start, template } = input;
  const next = nextDue(input, from)?.day ?? null;
  const rule: Rule = {
    id,
    version: 1,
    every,
    start,
    end,
    next,
    status: next ? "active" : "ended",
    reason: null,
    template,
  };
  return { rule, groupId, last: null, from };
}

const latest = (...days: IsoDate[]) => days.sort(byAscii).at(-1) as IsoDate;

/**
 * Where a changed rule goes on: never before what it has created, without days that are over after another rhythm, a
 * pause or its end, and never with years of expenses because it starts long ago. `from` follows the first day unless
 * it was another one.
 */
export function goOn(
  row: RuleRow,
  schedule: Pick<Rule, "every" | "start" | "end">,
  status: "active" | "paused",
): { next: IsoDate | null; from: IsoDate } {
  const { rule, last } = row;
  const today = todayUtc();
  const old = row.from ?? rule.next ?? rule.start;
  const from = old === rule.start ? schedule.start : old;
  const isSame = rule.every === schedule.every && rule.start === schedule.start;
  let earliest = last
    ? latest(dayAfter(last), today)
    : latest(from, schedule.start, addDays(today, -LIMITS.daysBack));
  if (isSame && rule.next) earliest = rule.next;
  const isResumed = rule.status !== "active" && status === "active";
  if (isResumed) earliest = latest(earliest, today);
  return { next: nextDue(schedule, earliest)?.day ?? null, from };
}
