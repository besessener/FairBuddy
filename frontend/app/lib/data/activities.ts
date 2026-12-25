import type {
  Activity,
  ActivityChange,
  ActivityType,
  Actor,
  DefaultSplit,
  Entry,
  EntryActivity,
  EntryInput,
  Group,
  IsoTime,
  Rule,
  Ulid,
} from "../client";
import { without } from "./rules";

type GroupFields = Pick<Group, "name" | "emoji" | "color" | "currency"> & {
  defaultSplit: DefaultSplit;
};

function changesOf<V>(
  before: V,
  after: V,
  named: (keyof V & ActivityChange["field"])[],
  unnamed: (keyof V & ActivityChange["field"])[],
): ActivityChange[] {
  const differs = (field: keyof V) =>
    canonical(before[field]) !== canonical(after[field]);
  return [
    ...named.filter(differs).map((field) => ({
      field,
      from: before[field] as string | number | null,
      to: after[field] as string | number | null,
    })),
    ...unnamed
      .filter(differs)
      .map((field) => ({ field, from: null, to: null })),
  ];
}

/** Text that is equal for equal content: the order of keys says nothing. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, part: unknown) =>
    part && typeof part === "object" && !Array.isArray(part)
      ? Object.fromEntries(
          Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : part,
  );
}

export function groupChanges(
  before: GroupFields,
  after: GroupFields,
): ActivityChange[] {
  return changesOf(
    before,
    after,
    ["name", "emoji", "color", "currency"],
    ["defaultSplit"],
  );
}

/** Whoever pays alone still does when only the amount is another one. */
function withPayers(entry: EntryInput) {
  const people = Object.keys(entry.payers);
  return { ...entry, payers: people.length > 1 ? entry.payers : people };
}

export function entryChanges(
  before: EntryInput,
  after: EntryInput,
): ActivityChange[] {
  return changesOf(
    withPayers(before),
    withPayers(after),
    ["title", "amount", "currency", "date", "category", "kind"],
    ["note", "payers", "split"],
  );
}

/** The two sides of a payment, with the names they have now. */
function sidesOf(entry: Entry, { members }: Group) {
  const actor = (id = ""): Actor | null => {
    const name = members.find((member) => member.id === id)?.name;
    return name === undefined ? null : { id, name };
  };
  if (entry.kind !== "payment" || !("values" in entry.split)) {
    return { payer: null, payee: null };
  }
  const [payer] = Object.keys(entry.payers);
  const [payee] = Object.keys(entry.split.values);
  return { payer: actor(payer), payee: actor(payee) };
}

/** One record of what somebody did. `about` fills in what it was done to. */
export function activity(
  id: Ulid,
  at: IsoTime,
  group: Group,
  type: ActivityType,
  actor: Actor | null,
  about: {
    entry?: Entry;
    before?: EntryInput;
    member?: Actor;
    rule?: Rule;
    changes?: ActivityChange[];
    count?: number;
  } = {},
): EntryActivity {
  const { entry, before = null, member = null, rule } = about;
  return {
    id,
    at,
    groupId: group.id,
    type,
    actor,
    entry: entry
      ? {
          id: entry.id,
          kind: entry.kind,
          title: entry.title,
          category: entry.category,
          amount: entry.amount,
          currency: entry.currency,
          ...sidesOf(entry, group),
        }
      : null,
    member,
    rule: rule
      ? {
          id: rule.id,
          title: rule.template.title,
          category: rule.template.category,
          amount: rule.template.amount,
          currency: group.currency,
        }
      : null,
    changes: about.changes ?? [],
    count: about.count ?? null,
    before,
  };
}

/** A record as lists show it. */
export function withoutBefore(told: EntryActivity): Activity {
  return without(told, "before");
}
