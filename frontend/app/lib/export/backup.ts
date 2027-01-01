import type {
  ApiClient,
  DefaultSplit,
  Group,
  GroupInput,
  IsoTime,
  Member,
  MemberId,
  NewEntry,
  RuleInput,
  Ulid,
} from "../client";
import { todayUtc } from "../clock";
import { withoutGone } from "../data/recurring";
import { ApiError, isTransient, withRetry } from "../data/retry";
import { isCurrency } from "../domain/currencyList";
import { isDate, validateEntry } from "../domain/entry";
import { byAscii, isUlid } from "../domain/ids";
import { CATEGORIES, COLORS, LIMITS } from "../domain/limits";
import { addDays } from "../domain/schedule";
import { renameNames, renameSplit } from "../domain/rename";
import { splitError } from "../domain/split";
import { checkText, type TextFieldName } from "../domain/text";
import { siblingId, ulid } from "../ulid";

type BackupRule = RuleInput & { paused: boolean };
interface BackupGroup {
  group: GroupInput;
  defaultSplit: DefaultSplit;
  archived: MemberId[];
  entries: NewEntry[];
  rules: BackupRule[];
}
export interface Backup {
  format: "fairbuddy";
  version: 1;
  exportedAt: IsoTime;
  groups: BackupGroup[];
}

// ---------------------------------------------------------------- reading a file

type Check = (value: unknown) => boolean;

const isText: Check = (value) => typeof value === "string";
const isTime: Check = (value) =>
  typeof value === "string" && !Number.isNaN(Date.parse(value));
const isInteger: Check = Number.isSafeInteger;
const oneOf =
  (...options: readonly unknown[]): Check =>
  (value) =>
    options.includes(value);
const orNull =
  (check: Check): Check =>
  (value) =>
    value === null || check(value);
const listOf =
  (check: Check, max: number): Check =>
  (value) =>
    Array.isArray(value) && value.length <= max && value.every(check);
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
/** Exactly these fields; the server refuses unknown ones. */
const shape =
  (
    fields: Record<string, Check>,
    optional: Record<string, Check> = {},
  ): Check =>
  (value) =>
    isObject(value) &&
    Object.entries(fields).every(([key, check]) => check(value[key])) &&
    Object.entries(value).every(
      ([key, field]) =>
        Object.hasOwn(fields, key) ||
        (Object.hasOwn(optional, key) && optional[key]?.(field)),
    );
const isId: Check = (value) => typeof value === "string" && isUlid(value);
const isDay: Check = (value) => typeof value === "string" && isDate(value);
const isTextOf =
  (field: TextFieldName): Check =>
  (value) =>
    typeof value === "string" && "value" in checkText(field, value);
const perMember: Check = (value) =>
  isObject(value) &&
  Object.entries(value).every(
    ([key, amount]) => isUlid(key) && isInteger(amount),
  );

const isSpot = shape({ id: isId, name: isTextOf("name") });
const isGroupInput = shape({
  id: isId,
  name: isTextOf("groupName"),
  emoji: isTextOf("emoji"),
  color: oneOf(...COLORS),
  currency: (value) => typeof value === "string" && isCurrency(value),
  me: isSpot,
  members: listOf(isSpot, LIMITS.spots - 1),
});
const members = listOf(isId, LIMITS.spots);
const isItem = shape({ name: isText, price: isInteger, units: perMember });
const isSplit: Check = (value) =>
  [
    shape({ mode: oneOf("equal"), members }),
    shape({ mode: oneOf("shares", "percent", "exact"), values: perMember }),
    shape({
      mode: oneOf("items"),
      members,
      items: listOf(isItem, LIMITS.items),
    }),
  ].some((check) => check(value));
const isDefaultSplit: Check = (value) =>
  [
    shape({ mode: oneOf("equal") }),
    shape({ mode: oneOf("shares", "percent"), values: perMember }),
  ].some((check) => check(value));
const isEntry = shape({
  id: isId,
  kind: oneOf("expense", "refund", "payment"),
  title: isText,
  category: orNull(oneOf(...CATEGORIES)),
  note: isText,
  date: isText,
  amount: isInteger,
  currency: isText,
  rate: orNull(isText),
  baseAmount: isInteger,
  payers: perMember,
  split: isSplit,
  method: orNull(oneOf("paypal", "bank", "cash", "other")),
});
const isRule = shape(
  {
    id: isId,
    every: oneOf("week", "month", "year"),
    start: isDay,
    end: orNull(isDay),
    paused: oneOf(true, false),
    template: shape({
      title: isText,
      note: isText,
      category: oneOf(...CATEGORIES),
      amount: isInteger,
      payers: perMember,
      split: isSplit,
    }),
  },
  { from: isDay },
);
const isBackup = shape({
  format: oneOf("fairbuddy"),
  version: oneOf(1),
  exportedAt: isTime,
  groups: listOf(
    shape({
      group: isGroupInput,
      defaultSplit: isDefaultSplit,
      archived: members,
      entries: listOf(isEntry, LIMITS.entries),
      rules: listOf(isRule, LIMITS.rules),
    }),
    LIMITS.spots,
  ),
});

function areDistinct(ids: Ulid[]): boolean {
  return new Set(ids).size === ids.length;
}

/** What the types cannot say: names fit together and every entry is one the server would take. */
function isConsistent({
  group,
  defaultSplit,
  archived,
  entries,
  rules,
}: BackupGroup): boolean {
  const today = todayUtc();
  const spots = [group.me, ...group.members].map(({ id }) => id);
  const checked = {
    currency: group.currency,
    members: spots.map((id) => ({ id, archived: false }) as Member),
  };
  const active = spots.filter((id) => !archived.includes(id));
  const isValid = (entry: NewEntry) =>
    validateEntry(entry, checked, null, today).length === 0;
  const occurrence = ({ id, template }: BackupRule): NewEntry => ({
    ...template,
    id,
    kind: "expense",
    date: today,
    currency: group.currency,
    rate: null,
    baseAmount: template.amount,
    method: null,
  });
  return (
    [spots, entries.map(({ id }) => id), rules.map(({ id }) => id)].every(
      areDistinct,
    ) &&
    archived.every((id) => spots.includes(id) && id !== group.me.id) &&
    (defaultSplit.mode === "equal" ||
      (splitError(defaultSplit, 0) === null &&
        Object.keys(defaultSplit.values).every((id) => active.includes(id)))) &&
    entries.every(isValid) &&
    rules.every(
      (rule) =>
        isValid(occurrence(rule)) &&
        (rule.end === null || rule.end >= rule.start),
    )
  );
}

/** A rule in an old backup can name somebody who was deleted. It must not make the whole file unreadable. */
function withoutLostNames({ group, rules, ...rest }: BackupGroup): BackupGroup {
  const spots = [group.me, ...group.members].map(({ id }) => id);
  return {
    ...rest,
    group,
    rules: rules.flatMap((rule) => {
      const template = withoutGone(rule.template, spots);
      return template ? [{ ...rule, template }] : [];
    }),
  };
}

/** Null when the file is no backup or somebody changed it so that it no longer fits together. */
export function parseBackup(text: string): Backup | null {
  try {
    const data: unknown = JSON.parse(text);
    if (!isBackup(data)) return null;
    const file = data as Backup;
    const backup = { ...file, groups: file.groups.map(withoutLostNames) };
    return areDistinct(backup.groups.map(({ group }) => group.id)) &&
      backup.groups.every(isConsistent)
      ? backup
      : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- restoring

/** The same groups under new ids, so that they stand next to the originals. Order and odd cents stay as they were. */
export function withFreshIds(backup: Backup): Backup {
  const groups = backup.groups.map(
    ({ group, defaultSplit, archived, entries, rules }): BackupGroup => {
      const spots = [group.me, ...group.members]
        .map(({ id }) => id)
        .sort(byAscii);
      // New ids rise, so the members keep their order and with it their odd cents.
      const fresh = new Map(spots.map((id) => [id, ulid()]));
      const rename = (id: MemberId) => fresh.get(id) ?? id;
      return {
        group: {
          ...group,
          id: ulid(),
          me: { ...group.me, id: rename(group.me.id) },
          members: group.members.map((member) => ({
            ...member,
            id: rename(member.id),
          })),
        },
        defaultSplit: renameSplit(defaultSplit, rename),
        archived: archived.map(rename),
        entries: entries.map((entry) => ({
          ...renameNames(entry, rename),
          id: siblingId(entry.id),
        })),
        rules: rules.map((rule) => ({
          ...rule,
          id: siblingId(rule.id),
          template: renameNames(rule.template, rename),
        })),
      };
    },
  );
  return { ...backup, groups };
}

const BATCH_BYTES = 400_000;

function batches(entries: NewEntry[]): NewEntry[][] {
  const encoder = new TextEncoder();
  const out: NewEntry[][] = [];
  let bytes = Infinity;
  for (const entry of entries) {
    const size = encoder.encode(JSON.stringify(entry)).length + 1;
    if (
      bytes + size > BATCH_BYTES ||
      out.at(-1)?.length === LIMITS.importBatch
    ) {
      out.push([]);
      bytes = 0;
    }
    out.at(-1)?.push(entry);
    bytes += size;
  }
  return out;
}

async function importRule(
  client: ApiClient,
  group: Group,
  rule: BackupRule,
): Promise<Group> {
  const { paused, ...input } = rule;
  const today = todayUtc();
  // A paused rule must not create anything between being made and being paused.
  const earliest = addDays(today, paused ? 2 : -LIMITS.daysBack);
  const wanted = input.from ?? input.start;
  const from = wanted > earliest ? wanted : earliest;
  if (input.end !== null && input.end < from) return group;
  const created = await client.createRule(group.id, { ...input, from });
  if (!paused || created.rule.status !== "active") return created.group;
  const { every, start, end, template } = input;
  const { version } = created.rule;
  const update = {
    version,
    every,
    start,
    end,
    status: "paused" as const,
    template,
  };
  return (await client.updateRule(group.id, input.id, update)).group;
}

/** A group starts with everybody in it, also those who have left since, and there is a limit for that. */
export function isTooLarge({ group }: BackupGroup): boolean {
  return group.members.length >= LIMITS.activeMembers;
}

/** Names the groups with too many people by paths such as `groups.1`. */
export function tooLarge({ groups }: Backup): ApiError {
  const fields = groups.flatMap((each, index) =>
    isTooLarge(each)
      ? [{ path: `groups.${index}`, code: "members" as const }]
      : [],
  );
  return new ApiError(409, "limit_reached", { fields });
}

/**
 * Safe to run twice: ids decide. Rules that are over are left out. Groups with too many people are left out too, and
 * named by the error at the end, when all others are there.
 */
export async function importBackup(
  client: ApiClient,
  backup: Backup,
  onProgress: (done: number, all: number) => void,
): Promise<void> {
  const all = backup.groups.reduce(
    (sum, { entries, rules }) => sum + 1 + entries.length + rules.length,
    0,
  );
  let done = 0;
  const advance = (steps: number) => onProgress((done += steps), all);
  for (const each of backup.groups) {
    const { group: input, defaultSplit, archived, entries, rules } = each;
    if (isTooLarge(each)) {
      advance(1 + entries.length + rules.length);
      continue;
    }
    let group = await client.createGroup(input);
    // Oldest first, because on one day the app shows what was added last at the top.
    for (const batch of batches(entries.toReversed())) {
      // The server leaves out what it has already, so after a busy moment or a lost answer the same batch may go again.
      await withRetry(() => client.importEntries(input.id, batch), isTransient);
      advance(batch.length);
    }
    for (const rule of rules) {
      group = await importRule(client, group, rule);
      advance(1);
    }
    // Entries need their people first; removing somebody who is settled archives the spot.
    for (const id of archived) {
      const isOpen = group.members.some(
        (member) => member.id === id && !member.archived,
      );
      if (isOpen) group = (await client.removeMember(input.id, id)) ?? group;
    }
    // Last, because it follows every change of the members.
    if (defaultSplit.mode !== "equal") {
      await client.updateGroup(input.id, {
        version: group.version,
        defaultSplit,
      });
    }
    advance(1);
  }
  if (backup.groups.some(isTooLarge)) throw tooLarge(backup);
}
