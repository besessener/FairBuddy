import type {
  Activity,
  ActivityChange,
  ActivityId,
  Group,
  GroupId,
  IsoDate,
  IsoTime,
  Page,
} from "../../lib/client";
import { now } from "../../lib/clock";

const FOLD_MS = 5 * 60_000;
const RESTORE_MS = 30 * 86_400_000;

/** What is loaded so far, newest first. */
export type Feed = Page<Activity>;

/** The newest page came again: what is older stays, unless a gap could be between them. */
export function refreshed(held: Feed | null, first: Feed): Feed {
  const fresh = new Set(first.items.map(({ id }) => id));
  if (!held?.items.some(({ id }) => fresh.has(id))) return first;
  const older = held.items.filter(({ id }) => !fresh.has(id));
  return { items: [...first.items, ...older], next: held.next };
}

export function extended(held: Feed, page: Feed): Feed {
  return { items: [...held.items, ...page.items], next: page.next };
}

function mergeChanges(
  newer: ActivityChange[],
  older: ActivityChange[],
): ActivityChange[] {
  const fields = new Map(older.map((change) => [change.field, change]));
  for (const change of newer) {
    const before = fields.get(change.field);
    fields.set(
      change.field,
      before ? { ...change, from: before.from } : change,
    );
  }
  // Changed and changed back: only what has no value to compare stays.
  return [...fields.values()].filter(
    ({ from, to }) => from !== to || from === null,
  );
}

/**
 * Edits of one entry by one person within five minutes become one record, the newest. A photo that
 * came right after a new entry belongs to it.
 */
export function folded(items: Activity[]): Activity[] {
  const out: Activity[] = [];
  /** By entry: the place of its last record, and the time of the oldest edit in it. */
  const last = new Map<string, { index: number; at: number }>();
  for (const item of items) {
    const { entry, actor, type } = item;
    const at = Date.parse(item.at);
    const held = entry && last.get(entry.id);
    const newer = held && out[held.index];
    const isSoon =
      held && newer?.actor?.id === actor?.id && held.at - at <= FOLD_MS;
    if (isSoon && type === "entry.created" && newer?.type === "entry.image") {
      out[held.index] = item;
      continue;
    }
    if (isSoon && type === "entry.updated" && newer?.type === type) {
      out[held.index] = {
        ...newer,
        changes: mergeChanges(newer.changes, item.changes),
      };
      held.at = at;
      continue;
    }
    if (entry) last.set(entry.id, { index: out.length, at });
    out.push(item);
  }
  return out;
}

/** The day on the calendar of this device. */
export function localDay(at: IsoTime): IsoDate {
  const date = new Date(at);
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
    .toISOString()
    .slice(0, 10);
}

export function byDay(
  items: Activity[],
): { day: IsoDate; items: Activity[] }[] {
  return [...Map.groupBy(items, ({ at }) => localDay(at))].map(
    ([day, items]) => ({ day, items }),
  );
}

type Unread = Pick<Group, "me" | "unread">;

const isMine = ({ actor }: Activity, group: Unread) => actor?.id === group.me;

/** What others did since I last looked: the newest records of each group, as many as it counts. */
export function unreadIds(
  items: Activity[],
  groups: Record<GroupId, Unread>,
): ActivityId[] {
  const left = new Map(
    Object.entries(groups).map(([id, { unread }]) => [id, unread]),
  );
  return items
    .filter((item) => {
      const group = groups[item.groupId];
      const count = left.get(item.groupId) ?? 0;
      if (!group || count === 0 || isMine(item, group)) return false;
      left.set(item.groupId, count - 1);
      return true;
    })
    .map(({ id }) => id);
}

/**
 * Groups that count as read once the list was shown: all their news are in it, or what is missing is older than a full
 * page. Whoever comes back to a hundred changes has seen that much happened, and does not have to load them all.
 */
export function readBy(
  items: Activity[],
  groups: Record<GroupId, Unread>,
  hasOlder: boolean,
): GroupId[] {
  return Object.entries(groups)
    .filter(([id, group]) => {
      const shown = items.filter(
        (item) => item.groupId === id && !isMine(item, group),
      );
      return group.unread > 0 && (hasOlder || shown.length >= group.unread);
    })
    .map(([id]) => id);
}

/** Deletions that can still be taken back: nothing has happened to the entry since. */
export function restorable(items: Activity[]): Set<ActivityId> {
  const seen = new Set<string>();
  const out = new Set<ActivityId>();
  for (const { id, at, type, entry } of items) {
    if (!entry || seen.has(entry.id)) continue;
    seen.add(entry.id);
    const isRecent = now() - Date.parse(at) < RESTORE_MS;
    if (type === "entry.deleted" && isRecent) out.add(id);
  }
  return out;
}
