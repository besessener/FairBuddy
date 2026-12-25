import type {
  AppState,
  DeletedGroup,
  Entry,
  Group,
  GroupId,
  IsoTime,
  Profile,
  Ulid,
} from "../client";
import {
  copyDatabase,
  type Database,
  type StoreName,
  type Transaction,
} from "./database";
import { type Cursor, groupOf, type Queued, type Stored } from "./queue";
import { without } from "./rules";

/** The stores a `Stored` is spread over. */
export const STATE_STORES: StoreName[] = ["kv", "groups", "entries", "queue"];

interface HomeRecord {
  /** Rises with every change, so that a tab notices what another one has saved. */
  generation: number;
  profile: Profile | null;
  deletedGroups: DeletedGroup[];
  hasHome: boolean;
  syncedAt: IsoTime | null;
  /** Missing in what an earlier version has saved. */
  edits?: Ulid[];
}
interface GroupRecord {
  group: Group;
  cursor: Cursor | undefined;
  written: Stored["written"][GroupId] | undefined;
}

function defined<V>(
  pairs: (readonly [string, V | undefined])[],
): Record<string, V> {
  return Object.fromEntries(
    pairs.filter((pair): pair is [string, V] => pair[1] !== undefined),
  );
}

export async function readGeneration(from: Transaction): Promise<number> {
  return (await from.get<HomeRecord>("kv", "home"))?.generation ?? 0;
}

async function readEntries(
  from: Transaction,
  group: GroupId,
): Promise<Record<string, Entry>> {
  const entries = await from.all<Entry>("entries", group);
  return Object.fromEntries(entries.map((entry) => [entry.id, entry]));
}

/** Entries are read only for the groups asked for and those with something in the queue. */
export async function readAll(
  from: Transaction,
  groups: Iterable<GroupId>,
): Promise<Stored> {
  const home = await from.get<HomeRecord>("kv", "home");
  const records = await from.all<GroupRecord>("groups");
  const queue = await from.all<Queued>("queue");
  const queued = queue.map(({ mutation }) => groupOf(mutation));
  const wanted = new Set([...groups, ...queued.filter((id) => id !== null)]);
  const entries: AppState["entries"] = {};
  for (const id of wanted) entries[id] = await readEntries(from, id);
  return {
    base: {
      profile: home?.profile ?? null,
      deletedGroups: home?.deletedGroups ?? [],
      groups: Object.fromEntries(records.map(({ group }) => [group.id, group])),
      entries,
    },
    cursors: defined(records.map(({ group, cursor }) => [group.id, cursor])),
    written: defined(records.map(({ group, written }) => [group.id, written])),
    queue: queue.sort((a, b) => a.position - b.position),
    hasHome: home?.hasHome ?? false,
    syncedAt: home?.syncedAt ?? null,
    edits: home?.edits ?? [],
  };
}

/** Adds the saved entries of one group. */
export async function withEntries(
  from: Transaction,
  stored: Stored,
  group: GroupId,
): Promise<Stored> {
  const entries = {
    ...stored.base.entries,
    [group]: await readEntries(from, group),
  };
  return { ...stored, base: { ...stored.base, entries } };
}

function saveEntries(
  to: Transaction,
  group: GroupId,
  before: Record<string, Entry> = {},
  after: Record<string, Entry> = {},
): void {
  if (before === after) return;
  for (const [id, entry] of Object.entries(after)) {
    if (before[id] !== entry) to.put("entries", [group, id], entry);
  }
  for (const id of Object.keys(before)) {
    if (!(id in after)) to.remove("entries", [group, id]);
  }
}

/** Writes only what is different. */
export function saveChanges(
  to: Transaction,
  before: Stored,
  after: Stored,
  generation: number,
): void {
  const { profile, deletedGroups, groups, entries } = after.base;
  const { hasHome, syncedAt, edits } = after;
  const home: HomeRecord = {
    generation,
    profile,
    deletedGroups,
    hasHome,
    syncedAt,
    edits,
  };
  to.put("kv", "home", home);

  for (const [id, group] of Object.entries(groups)) {
    const cursor = after.cursors[id];
    const written = after.written[id];
    const isSame =
      before.base.groups[id] === group &&
      before.cursors[id] === cursor &&
      before.written[id] === written;
    const record: GroupRecord = { group, cursor, written };
    if (!isSame) to.put("groups", id, record);
  }
  for (const id of Object.keys(before.base.groups)) {
    if (id in groups) continue;
    to.remove("groups", id);
    to.removeAll("entries", id);
  }
  for (const [id, list] of Object.entries(entries)) {
    saveEntries(to, id, before.base.entries[id], list);
  }

  const old = new Map(before.queue.map((item) => [item.id, item]));
  for (const item of after.queue) {
    if (old.get(item.id) !== item) to.put("queue", item.id, item);
    old.delete(item.id);
  }
  for (const id of old.keys()) to.remove("queue", id);
}

/**
 * Hands one person's data on. A database that is in use has its own, maybe newer, copy of the server's state, so it
 * only gets what nobody else has: what was not sent, pictures and drafts.
 */
export async function handOver(from: Database, to: Database): Promise<void> {
  const isInUse = await to.transact(["kv"], (transaction) =>
    transaction.get("kv", "home"),
  );
  if (!isInUse) return copyDatabase(from, to);
  await copyDatabase(from, to, ["queue", "images", "drafts"]);
  await to.transact(["kv"], async (transaction) => {
    const home = await transaction.get<HomeRecord>("kv", "home");
    if (!home) return;
    const generation = home.generation + 1; // so that other tabs look
    transaction.put("kv", "home", { ...home, generation });
  });
}

/** A group that is gone, or that I can no longer see. */
export function withoutGroup(stored: Stored, id: GroupId): Stored {
  if (!(id in stored.base.groups)) return stored;
  const { groups, entries } = stored.base;
  return {
    ...stored,
    base: {
      ...stored.base,
      groups: without(groups, id),
      entries: without(entries, id),
    },
    cursors: without(stored.cursors, id),
    written: without(stored.written, id),
  };
}
