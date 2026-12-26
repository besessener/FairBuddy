import type {
  ActivityType,
  Actor,
  AppState,
  Entry,
  EntryId,
  EntryResult,
  Group,
  GroupId,
  IsoDate,
  Member,
  MemberId,
  Mutation,
  PerMember,
  Profile,
  Rule,
  Ulid,
} from "../client";
import { now, todayUtc } from "../clock";
import { membersOf } from "../domain/entry";
import { byAscii } from "../domain/ids";
import { addDays } from "../domain/schedule";
import { activity } from "./activities";
import type { Transaction } from "./database";
import { apply, isoTime, me } from "./rules";

const KEEP_DAYS = 30;

/** A group with what the interface does not show. */
export interface GroupRow {
  group: Group;
  /** Number of entries that name a member, deleted ones included. */
  uses: PerMember<number>;
}
export interface DeletedGroupRow extends GroupRow {
  purgeAt: IsoDate;
}
export interface DeletedEntryRow {
  entry: Entry;
  purgeAt: IsoDate;
}
export interface RuleRow {
  rule: Rule;
  groupId: GroupId;
  /** Day of the last occurrence that was created. */
  last: IsoDate | null;
  /** Nothing is created before this day. Missing in what was saved before this existed. */
  from?: IsoDate;
}
export interface ImageRow {
  jpeg: ArrayBuffer;
}
export function purgeDate(): IsoDate {
  return addDays(todayUtc(), KEEP_DAYS);
}

export function balancesOf({
  revision,
  members,
}: Group): EntryResult["balances"] {
  return {
    revision,
    members: Object.fromEntries(
      members.map(({ id, balance }) => [id, balance]),
    ),
  };
}

export function isActive({ archived }: Member): boolean {
  return !archived;
}

/** One group inside a transaction. Everything that is changed is saved by `save`. */
export class OpenGroup {
  group: Group;
  private readonly uses: PerMember<number>;

  constructor(
    private readonly transaction: Transaction,
    row: GroupRow,
  ) {
    this.group = row.group;
    this.uses = { ...row.uses };
  }

  get id(): GroupId {
    return this.group.id;
  }

  save(): void {
    const members = this.group.members.map((member) => ({
      ...member,
      used: (this.uses[member.id] ?? 0) > 0,
    }));
    this.group = { ...this.group, members };
    this.transaction.put("groups", this.id, this.row());
  }

  row(): GroupRow {
    return { group: this.group, uses: this.uses };
  }

  live(entry: EntryId): Promise<Entry | undefined> {
    return this.transaction.get<Entry>("entries", [this.id, entry]);
  }

  async deleted(entry: EntryId): Promise<Entry | undefined> {
    const key: [string, string] = [this.id, entry];
    const row = await this.transaction.get<DeletedEntryRow>("trash", key);
    return row?.entry;
  }

  async liveOrDeleted(entry: EntryId): Promise<Entry | undefined> {
    return (await this.live(entry)) ?? (await this.deleted(entry));
  }

  /** The members of `before` are no longer named, those of `after` are. */
  use(before: Entry | null, after: Entry | null): void {
    const count = (entry: Entry | null, by: number) => {
      for (const id of entry ? membersOf(entry) : []) {
        this.uses[id] = (this.uses[id] ?? 0) + by;
      }
    };
    count(before, -1);
    count(after, 1);
  }

  /** The way the server tells what happened: one record per write. */
  tell(
    id: Ulid,
    type: ActivityType,
    actor: Actor | null,
    about?: Parameters<typeof activity>[5],
  ): void {
    const { group } = this;
    const at = isoTime(now());
    const told = activity(id, at, group, type, actor, about);
    this.transaction.put("activity", [group.id, id], told);
    this.group = {
      ...group,
      lastActivityAt: at,
      lastActivityId: id,
      unread: group.unread + (actor ? 0 : 1),
    };
  }

  /** The same change of the state that the screens have shown already. */
  change(
    profile: Profile | null,
    mutation: Mutation,
    held?: Entry,
  ): Entry | undefined {
    const entries = held ? { [held.id]: held } : {};
    const state: AppState = {
      profile,
      groups: { [this.id]: this.group },
      deletedGroups: [],
      entries: { [this.id]: entries },
    };
    const next = apply(state, mutation);
    this.group = next.groups[this.id] ?? this.group;
    return Object.values(next.entries[this.id] ?? {})[0];
  }

  putEntry(entry: Entry): void {
    const key: [string, string] = [this.id, entry.id];
    if (entry.deletedAt) {
      const row: DeletedEntryRow = { entry, purgeAt: purgeDate() };
      this.transaction.put("trash", key, row);
      this.transaction.remove("entries", key);
    } else {
      this.transaction.put("entries", key, entry);
      this.transaction.remove("trash", key);
    }
  }

  result(entry: Entry): EntryResult {
    return { entry, balances: balancesOf(this.group) };
  }
}

/** Saves a whole group that was made elsewhere, with one record for each entry. For the example data. */
export function putGroup(
  transaction: Transaction,
  { group, entries, rules }: { group: Group; entries: Entry[]; rules: Rule[] },
  idAt: (at: string, index: number) => Ulid,
): void {
  const uses: PerMember<number> = {};
  entries
    .flatMap(membersOf)
    .forEach((id: MemberId) => (uses[id] = (uses[id] ?? 0) + 1));
  const told = entries
    .map((entry, index) => {
      const { createdAt, createdBy } = entry;
      const id = idAt(createdAt, index + 1);
      const about = { entry };
      return activity(id, createdAt, group, "entry.created", createdBy, about);
    })
    .sort((a, b) => byAscii(a.id, b.id));
  const start = idAt(group.createdAt, 0);
  const lastActivityId = told.at(-1)?.id ?? start;
  told.push(
    activity(start, group.createdAt, group, "group.created", me(group)),
  );

  const row: GroupRow = { group: { ...group, lastActivityId }, uses };
  transaction.put("groups", group.id, row);
  for (const each of told) {
    transaction.put("activity", [group.id, each.id], each);
  }
  for (const entry of entries) {
    transaction.put("entries", [group.id, entry.id], entry);
  }
  for (const rule of rules) {
    const days = entries
      .filter(({ ruleId }) => ruleId === rule.id)
      .map(({ date }) => date);
    const last = days.sort().at(-1) ?? null;
    const saved: RuleRow = { rule, groupId: group.id, last };
    transaction.put("rules", [group.id, rule.id], saved);
  }
}
