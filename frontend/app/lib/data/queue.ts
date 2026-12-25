import type {
  ActivityId,
  ApiErrorCode,
  AppState,
  Entry,
  EntryId,
  Group,
  GroupId,
  IsoTime,
  Mutation,
  MutationKind,
  Receipt,
  Ulid,
} from "../client";
import { membersOf, sameEntry } from "../domain/entry";
import type { ApiError } from "./retry";
import {
  apply,
  coalesce,
  EMPTY_STATE,
  inverse,
  merge,
  mergeGroup,
  without,
} from "./rules";

export interface Queued {
  /** Id of the mutation. */
  id: Ulid;
  /** The order of sending. Not the id: a clock can go back between two visits. */
  position: number;
  mutation: Mutation;
  /** Above 0, the server may already have it, even without an answer. */
  attempts: number;
  /** Set: refused, and set aside until somebody decides. */
  error: ApiErrorCode | null;
  /** The stored entry that is in the way. */
  current: Entry | null;
  /** More than one change is in it, so undoing one cannot simply drop it. */
  merged: boolean;
  /** Milliseconds. Until then it can still be taken back without a trace. */
  notBefore: number;
}

/** Up to where the entries of a group are known. Exists once all of them were loaded. */
export interface Cursor {
  known: number;
  since: ActivityId;
}
/** The result of an own write that the next read may not know about yet. */
interface Written {
  revision: number;
  entry: Entry;
}

/** Everything that survives a reload. Values are never changed, only replaced. */
export interface Stored {
  /** What the server has confirmed. */
  base: AppState;
  cursors: Record<GroupId, Cursor>;
  written: Record<GroupId, Written[]>;
  queue: Queued[];
  /** Whether home was ever loaded, so that no groups means that there are none. */
  hasHome: boolean;
  /** Time of the last read. */
  syncedAt: IsoTime | null;
  /** The last edits that are in here, so that none of them is made again from the journal. */
  edits: Ulid[];
}
export const NOTHING: Stored = {
  base: EMPTY_STATE,
  cursors: {},
  written: {},
  queue: [],
  hasHome: false,
  syncedAt: null,
  edits: [],
};

export function groupOf(mutation: Mutation): GroupId | null {
  if (mutation.kind === "profile.put") return null;
  return mutation.kind === "group.create"
    ? mutation.group.id
    : mutation.groupId;
}

function entryOf(mutation: Mutation): EntryId | null {
  if ("entryId" in mutation) return mutation.entryId;
  return "entry" in mutation ? mutation.entry.id : null;
}

export function blobOf(mutation: Mutation): Ulid | null {
  return "blobId" in mutation ? mutation.blobId : null;
}

/** What the screens show: the confirmed state with everything on top that is not refused. */
export function viewOf({ base, queue }: Stored): AppState {
  return queue.reduce((state, { error, mutation }) => {
    if (error) return state;
    try {
      return apply(state, mutation);
    } catch {
      return state; // One broken change must not take the whole app down.
    }
  }, base);
}

/** What has to exist on the server before a mutation makes sense. */
function needs(mutation: Mutation): string[] {
  if (mutation.kind === "profile.put") return [];
  if (mutation.kind === "group.create") return ["profile"];
  const { groupId, kind } = mutation;
  const all = [groupId];
  const entry = entryOf(mutation);
  if (entry) all.push(`entry ${groupId} ${entry}`);
  const members = (ids: string[]) =>
    all.push(...ids.map((id) => `member ${groupId} ${id}`));
  if (kind === "entry.create") members(membersOf(mutation.entry));
  if (kind === "entry.update") members(membersOf(mutation.update));
  if (kind === "member.rename") members([mutation.memberId]);
  if (kind === "entry.image") all.push(`image ${groupId} ${entry}`);
  const split = kind === "group.update" ? mutation.patch.defaultSplit : null;
  if (split && split.mode !== "equal") members(Object.keys(split.values));
  return all;
}

/** What is missing on the server as long as a mutation has not gone through. */
function gives(mutation: Mutation, base: AppState): string[] {
  switch (mutation.kind) {
    case "profile.put":
      return base.profile ? [] : ["profile"];
    case "group.create":
      return [mutation.group.id];
    case "member.add":
      return [`member ${mutation.groupId} ${mutation.member.id}`];
    case "entry.image":
      return [`image ${mutation.groupId} ${mutation.entryId}`];
    case "entry.create":
    case "entry.update":
    case "entry.delete":
    case "entry.restore":
      return [`entry ${mutation.groupId} ${entryOf(mutation)}`];
    default:
      return [];
  }
}

function replace(stored: Stored, item: Queued): Stored {
  const queue = stored.queue.map((old) => (old.id === item.id ? item : old));
  return { ...stored, queue };
}

function remove(stored: Stored, drop: (item: Queued) => boolean): Stored {
  const queue = stored.queue.filter((item) => !drop(item));
  return queue.length === stored.queue.length ? stored : { ...stored, queue };
}

function append(stored: Stored, mutation: Mutation, notBefore: number): Stored {
  const position = (stored.queue.at(-1)?.position ?? 0) + 1;
  const item: Queued = {
    id: mutation.id,
    position,
    mutation,
    attempts: 0,
    error: null,
    current: null,
    merged: false,
    notBefore,
  };
  return { ...stored, queue: [...stored.queue, item] };
}

/** Adds a change, or puts it into the last one of its scope as long as nothing of that was sent. */
function enqueue(stored: Stored, mutation: Mutation, notBefore = 0): Stored {
  const { kind, scope } = mutation;
  let next = stored;
  if (kind === "entry.update" || kind === "entry.delete") {
    // A new version of the entry replaces one that was refused.
    next = remove(
      next,
      (item) =>
        item.error !== null &&
        (item.mutation.kind === "entry.update" ||
          item.mutation.kind === "entry.delete") &&
        item.mutation.groupId === mutation.groupId &&
        item.mutation.entryId === mutation.entryId,
    );
  }
  const last = next.queue.findLast((item) => item.mutation.scope === scope);
  if (last && last.attempts === 0 && !last.error) {
    const merged = coalesce(last.mutation, mutation);
    if (merged) {
      return replace(next, {
        ...last,
        mutation: merged,
        merged: true,
        notBefore,
      });
    }
  }
  return append(next, mutation, notBefore);
}

function heldBy(mutation: Mutation, state: AppState): Entry | undefined {
  const group = groupOf(mutation);
  const entry = entryOf(mutation);
  return group && entry ? state.entries[group]?.[entry] : undefined;
}

function atVersion(mutation: Mutation, version: number): Mutation {
  if (mutation.kind === "entry.delete") return { ...mutation, version };
  if (mutation.kind !== "entry.update") return mutation;
  return { ...mutation, update: { ...mutation.update, version } };
}

function versionOf(mutation: Mutation): number | null {
  if (mutation.kind === "entry.delete") return mutation.version;
  return mutation.kind === "entry.update" ? mutation.update.version : null;
}

/** The version can be lower than expected when an earlier change was merged or dropped, never higher. */
function withRealVersion(mutation: Mutation, state: AppState): Mutation {
  const version = versionOf(mutation);
  const held = heldBy(mutation, state);
  return version && held && held.version < version
    ? atVersion(mutation, held.version)
    : mutation;
}

/**
 * Whoever changes an entry has seen a certain content. As long as that is still the content, the present version is
 * the right one, whatever happened to the queue in the meantime. If not, the server has to find the conflict.
 */
function onTopOf(
  mutation: Mutation,
  state: AppState,
  seen: Entry | null | undefined,
): Mutation {
  const held = heldBy(mutation, state);
  return held && seen && sameEntry(held, seen)
    ? atVersion(mutation, held.version)
    : withRealVersion(mutation, state);
}

/** The entry that somebody has changed while looking at `view`, as it was there. */
export function seenIn(view: AppState, mutation: Mutation): Entry | null {
  const shown = heldBy(mutation, view);
  return shown?.version === versionOf(mutation) ? shown : null;
}

/** Adds what somebody did. `seen` belongs to the mutations one by one. */
function enqueueAll(
  stored: Stored,
  mutations: Mutation[],
  seen: (Entry | null)[],
  notBefore: number,
): Stored {
  let state = viewOf(stored);
  return mutations.reduce((next, mutation, index) => {
    const fitting = onTopOf(mutation, state, seen[index]);
    state = apply(state, fitting);
    return enqueue(next, fitting, notBefore);
  }, stored);
}

/**
 * The next mutation to send, already counted as an attempt: from here on it can have arrived.
 * `waits` holds what failed for the moment and when to try again. `wake`: when to look again.
 */
export function take(
  stored: Stored,
  now: number,
  waits: ReadonlyMap<Ulid, number>,
): [Stored, { item: Queued | null; wake: number | null }] {
  const missing = new Set<string>();
  const scopes = new Set<string>();
  let wake: number | null = null;
  const later = (time: number) => {
    wake = Math.min(wake ?? time, time);
  };
  for (const item of stored.queue) {
    const { mutation, error, notBefore } = item;
    const wait = waits.get(item.id) ?? 0;
    if (error || needs(mutation).some((need) => missing.has(need))) {
      gives(mutation, stored.base).forEach((given) => missing.add(given));
    } else if (wait > now) {
      later(wait);
      if (mutation.scope === "me") break;
      scopes.add(mutation.scope);
    } else if (scopes.has(mutation.scope)) {
      continue;
    } else if (notBefore > now) {
      later(notBefore);
      gives(mutation, stored.base).forEach((given) => missing.add(given));
    } else {
      const next = {
        ...item,
        mutation: withRealVersion(mutation, stored.base),
        attempts: item.attempts + 1,
      };
      return [replace(stored, next), { item: next, wake }];
    }
  }
  return [stored, { item: null, wake }];
}

/**
 * Whether something still has to be sent before a call that relies on it. What waits for a refused change does not
 * count: it needs a decision, not time.
 */
export function hasWaiting({ queue, base }: Stored, scope?: GroupId): boolean {
  const missing = new Set<string>();
  return queue.some(({ mutation, error, notBefore }) => {
    if (error || needs(mutation).some((need) => missing.has(need))) {
      gives(mutation, base).forEach((given) => missing.add(given));
      return false;
    }
    const isRelated =
      !scope || mutation.scope === "me" || mutation.scope === scope;
    return isRelated && !notBefore;
  });
}

/** Nobody else can have added anything to a group that was just made, so its entries are known: none. */
function withNewGroup(stored: Stored, group: Group): Stored {
  const { id, revision, lastActivityId, entryCount } = group;
  const base = mergeGroup(stored.base, group);
  if (entryCount > 0 || stored.cursors[id]) return { ...stored, base };
  const cursor: Cursor = { known: revision, since: lastActivityId };
  return { ...stored, base, cursors: { ...stored.cursors, [id]: cursor } };
}

/** Sent: the answer becomes part of the confirmed state, in the same step in which the item leaves. */
export function settle(stored: Stored, item: Queued, receipt: Receipt): Stored {
  const next = remove(stored, ({ id }) => id === item.id);
  if (item.mutation.kind === "group.link") {
    return { ...next, base: apply(next.base, item.mutation) };
  }
  if (item.mutation.kind === "group.create" && receipt.group) {
    return withNewGroup(next, receipt.group);
  }
  if (!receipt.entry) return { ...next, base: merge(next.base, receipt) };

  const { groupId, result } = receipt.entry;
  const { revision } = result.balances;
  const known = next.cursors[groupId]?.known ?? 0;
  if (revision <= known) return next; // A read that came later has it already.
  const written = [
    ...(next.written[groupId] ?? []).filter(
      ({ entry }) => entry.id !== result.entry.id,
    ),
    { revision, entry: result.entry },
  ];
  return {
    ...next,
    base: merge(next.base, receipt),
    written: { ...next.written, [groupId]: written },
  };
}

function putEntry(base: AppState, group: GroupId, entry: Entry): AppState {
  const list = base.entries[group] ?? {};
  const next = entry.deletedAt
    ? without(list, entry.id)
    : { ...list, [entry.id]: entry };
  return { ...base, entries: { ...base.entries, [group]: next } };
}

/** The server said no. The change leaves the view and stays listed. */
export function refuse(stored: Stored, id: Ulid, error: ApiError): Stored {
  const item = stored.queue.find((queued) => queued.id === id);
  if (!item) return stored;
  const { mutation } = item;
  const { code, current } = error;
  if (
    mutation.kind === "group.update" &&
    code === "version_conflict" &&
    current
  ) {
    // It names only the fields that change, so it fits on top of any version.
    const patch = { ...mutation.patch, version: current.version };
    return {
      ...replace(stored, { ...item, mutation: { ...mutation, patch } }),
      base: mergeGroup(stored.base, current as Group),
    };
  }
  const group = groupOf(mutation);
  const theirs = current && entryOf(mutation) ? (current as Entry) : null;
  const next = replace(stored, { ...item, error: code, current: theirs });
  if (!theirs || !group) return next;
  return { ...next, base: putEntry(next.base, group, theirs) };
}

function retry(stored: Stored, id: Ulid): Stored {
  const item = stored.queue.find((queued) => queued.id === id);
  if (!item?.error) return stored;
  return replace(stored, { ...item, error: null, current: null });
}

/**
 * Drops a change the server does not have, with everything that cannot exist without it.
 * One that may have arrived stays: only the inverse can take it back.
 */
function discard(stored: Stored, id: Ulid): Stored {
  const item = stored.queue.find((queued) => queued.id === id);
  if (!item || (item.attempts > 0 && !item.error)) return stored;
  const { mutation, position } = item;
  const isStart =
    mutation.kind === "entry.create" || mutation.kind === "group.create";
  const lost = isStart ? gives(mutation, stored.base) : [];
  return remove(
    stored,
    (other) =>
      other === item ||
      (other.position > position &&
        needs(other.mutation).some((need) => lost.includes(need))),
  );
}

function shiftVersion(item: Queued, by: number): Queued {
  const version = versionOf(item.mutation);
  if (version === null) return item;
  return { ...item, mutation: atVersion(item.mutation, version + by) };
}

/** Sends a refused change again on top of what is stored now. `restoreId` is for bringing the entry back first. */
function keepMine(stored: Stored, id: Ulid, restoreId: Ulid): Stored {
  const item = stored.queue.find((queued) => queued.id === id);
  if (!item?.error) return stored;
  const { mutation, current, position } = item;
  if (!current || !("groupId" in mutation)) return retry(stored, id);
  if (current.deletedAt && mutation.kind === "entry.delete") {
    return remove(stored, (other) => other === item);
  }
  const target = current.version + (current.deletedAt ? 1 : 0);
  const by = target - (versionOf(mutation) ?? target);
  const queue = stored.queue.flatMap((other) => {
    const isLater =
      other.position > position &&
      groupOf(other.mutation) === mutation.groupId &&
      entryOf(other.mutation) === current.id;
    if (isLater) return [shiftVersion(other, by)];
    if (other !== item) return [other];
    const mine = {
      ...shiftVersion(item, by),
      attempts: 0,
      error: null,
      current: null,
    };
    if (!current.deletedAt) return [mine];
    const { groupId, scope } = mutation;
    const restore: Queued = {
      ...mine,
      id: restoreId,
      position: position - 0.5,
      merged: false,
      mutation: {
        id: restoreId,
        scope,
        kind: "entry.restore",
        groupId,
        entry: current,
      },
    };
    return [restore, mine];
  });
  return { ...stored, queue };
}

/** What undo needs to know about a change. */
export interface Step {
  done: Mutation;
  inverse: Mutation;
  /** The entry as the change left it. */
  after: Entry | undefined;
}

/** Null when there is no way back. */
export function stepOf(view: AppState, done: Mutation): Step | null {
  const back = inverse(view, done);
  return (
    back && { done, inverse: back, after: heldBy(done, apply(view, done)) }
  );
}

/** Whether the inverse still has something to work on. */
function isPossible(mutation: Mutation, view: AppState): boolean {
  const group = groupOf(mutation);
  const entry = entryOf(mutation);
  if (!group) return true;
  if (!entry) return group in view.groups;
  const exists = entry in (view.entries[group] ?? {});
  return mutation.kind === "entry.restore" ? !exists : exists;
}

function undoStep(stored: Stored, { done, inverse, after }: Step): Stored {
  const item = stored.queue.find(({ id }) => id === done.id);
  const isUnsent = item && (item.attempts === 0 || item.error);
  if (isUnsent && (!item.merged || done.kind === "entry.create")) {
    return discard(stored, item.id);
  }
  let next = stored;
  if (done.kind === "entry.create") {
    // Its photo does not have to be uploaded any more.
    next = remove(
      next,
      ({ mutation, attempts }) =>
        attempts === 0 &&
        mutation.kind === "entry.image" &&
        mutation.groupId === done.groupId &&
        mutation.entryId === done.entry.id,
    );
  }
  const view = viewOf(next);
  if (!isPossible(inverse, view)) return next;
  return enqueue(next, onTopOf(inverse, view, after));
}

/** Cancels what was not sent and sends the inverse of the rest. */
function undo(stored: Stored, steps: Step[]): Stored {
  return steps.reduceRight(undoStep, stored);
}

/** Goes on with the queue of a page that kept it in memory only. */
function restore(stored: Stored, items: Queued[]): Stored {
  return items.reduce((next, item) => {
    const held = next.queue.find(({ id }) => id === item.id);
    if (held) return replace(next, { ...item, position: held.position });
    const position = (next.queue.at(-1)?.position ?? 0) + 1;
    return { ...next, queue: [...next.queue, { ...item, position }] };
  }, stored);
}

const EDITS = { enqueueAll, undo, retry, discard, keepMine, restore };
type Rest<F> = F extends (stored: Stored, ...rest: infer R) => Stored
  ? R
  : never;
/** What somebody did, as plain data: it can be written down and done again by another page. */
export type Edit = {
  [Name in keyof typeof EDITS]: [Name, ...Rest<(typeof EDITS)[Name]>];
}[keyof typeof EDITS];

/** More than one page can have on its way at the same time. */
const MAX_EDITS = 100;

/** Does it once: a page that goes away does not know whether it was saved, so the next one tries again. */
export function applyEdit(stored: Stored, id: Ulid, edit: Edit): Stored {
  if (stored.edits.includes(id)) return stored;
  const [name, ...rest] = edit;
  const run = EDITS[name] as (stored: Stored, ...rest: unknown[]) => Stored;
  const next = run(stored, ...rest);
  if (next === stored) return stored;
  return { ...next, edits: [...stored.edits, id].slice(-MAX_EDITS) };
}

/** The groups whose entries an edit needs. */
export function groupsOf(edit: Edit): GroupId[] {
  const mutations =
    edit[0] === "enqueueAll"
      ? edit[1]
      : edit[0] === "undo"
        ? edit[1].map(({ inverse }) => inverse)
        : edit[0] === "restore"
          ? edit[1].map(({ mutation }) => mutation)
          : [];
  return mutations.map(groupOf).filter((id) => id !== null);
}

export interface QueueItem {
  id: Ulid;
  kind: MutationKind;
  groupId: GroupId | null;
  entryId: EntryId | null;
  state: "waiting" | "failed";
  error: ApiErrorCode | null;
  /** The stored entry of a conflict. */
  current: Entry | null;
  mutation: Mutation;
}

export function itemsOf({ queue }: Stored): QueueItem[] {
  return queue.map(({ id, mutation, error, current }) => ({
    id,
    kind: mutation.kind,
    groupId: groupOf(mutation),
    entryId: entryOf(mutation),
    state: error ? "failed" : "waiting",
    error,
    current,
    mutation,
  }));
}
