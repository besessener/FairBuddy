import type {
  Actor,
  AppState,
  Entry,
  EntryInput,
  Group,
  GroupId,
  GroupInput,
  IsoTime,
  Member,
  MemberId,
  Mutation,
  NewMember,
  PerMember,
  Profile,
  Receipt,
  Ulid,
} from "../client";
import { effect, entryInput, membersOf, sameEntry } from "../domain/entry";
import { addMember, applyDeltas } from "../domain/groups";
import { timeOf } from "../domain/ids";
import { defaultColor } from "../domain/limits";
import { ulid } from "../ulid";

export const EMPTY_STATE: AppState = {
  profile: null,
  groups: {},
  deletedGroups: [],
  entries: {},
};

/** The format of the server: whole seconds. */
export function isoTime(ms: number): IsoTime {
  return new Date(ms).toISOString().replace(/\.[0-9]+Z$/, "Z");
}

/** A copy that lacks one key. */
export function without<R extends object, K extends keyof R & string>(
  record: R,
  key: K,
): Omit<R, K>;
export function without<V>(
  record: Record<string, V>,
  key: string,
): Record<string, V>;
export function without(record: object, key: string): object {
  const copy: Record<string, unknown> = { ...record };
  delete copy[key];
  return copy;
}

export function me(group: Group): Actor {
  const name = group.members.find(({ id }) => id === group.me)?.name ?? "";
  return { id: group.me, name };
}

/** A payment waits for the person who got it, unless they recorded it or have no account. */
function confirmation(input: EntryInput, group: Group): boolean | null {
  if (input.kind !== "payment") return null;
  const receivers = membersOf({ payers: {}, split: input.split });
  return group.members.every(
    ({ id, account }) => !receivers.includes(id) || id === group.me || !account,
  );
}

/** Whether a payment waits for me to say that I got it. */
export function waitsForMe(entry: Entry | null, me: MemberId): boolean {
  return (
    entry?.confirmed === false &&
    "values" in entry.split &&
    me in entry.split.values
  );
}

function countToConfirm(
  group: Group,
  before: Entry | null,
  after: Entry | null,
): number {
  const waits = (entry: Entry | null) => Number(waitsForMe(entry, group.me));
  // Groups that were saved before this number existed have none.
  return Math.max(0, (group.toConfirm || 0) + waits(after) - waits(before));
}

/** What a change of an entry does to its group. `before` and `after` are null when the entry does not count. */
export function countEntry(
  group: Group,
  before: Entry | null,
  after: Entry | null,
): Group {
  const deltas: PerMember = {};
  const add = (entry: Entry, sign: 1 | -1) => {
    for (const id of membersOf(entry)) deltas[id] ??= 0;
    for (const [id, delta] of Object.entries(effect(entry).deltas)) {
      deltas[id] = (deltas[id] ?? 0) + sign * delta;
    }
  };
  if (before) add(before, -1);
  if (after) add(after, 1);
  return {
    ...applyDeltas(group, deltas),
    entryCount: group.entryCount + (after ? 1 : 0) - (before ? 1 : 0),
    toConfirm: countToConfirm(group, before, after),
  };
}

/** The counters every write moves on the server. */
export function record(group: Group, at: IsoTime): Group {
  return {
    ...group,
    revision: group.revision + 1,
    activityCount: group.activityCount + 1,
    lastActivityAt: at,
  };
}

export function newEntry(
  input: EntryInput,
  id: Ulid,
  group: Group,
  at: IsoTime,
): Entry {
  const { paid, shares } = effect({ ...input, id });
  const actor = me(group);
  return {
    ...entryInput(input),
    id,
    version: 1,
    baseCurrency: group.currency,
    paid,
    shares,
    confirmed: confirmation(input, group),
    ruleId: null,
    imageId: null,
    createdBy: actor,
    createdAt: at,
    updatedBy: null,
    updatedAt: at,
    deletedAt: null,
  };
}

/** The spot of somebody I already share a group with, or null when that person is not known there. */
export function knownMember(
  { id, name, known }: NewMember,
  groups: AppState["groups"],
): Member | null {
  if (!known) return null;
  const group = groups[known.groupId];
  const person = group?.members.find(({ id }) => id === known.memberId);
  if (!person?.account || person.id === group?.me) return null;
  const { emoji, color, imageId, personId } = person;
  const [spot] = addMember(EMPTY_GROUP, { id, name }).members;
  return {
    ...(spot as Member),
    account: true,
    emoji,
    color,
    imageId,
    personId,
  };
}

const EMPTY_GROUP = {
  members: [],
  defaultSplit: { mode: "equal" },
  version: 0,
} as unknown as Group;

function withMember(
  group: Group,
  member: NewMember,
  groups: AppState["groups"],
): Group {
  const next = addMember(group, member);
  const known = knownMember(member, groups);
  if (next === group || !known) return next;
  return { ...next, members: [...group.members, known] };
}

function newGroup(input: GroupInput, state: AppState, at: IsoTime): Group {
  const { id, name, emoji, color, currency, me, members } = input;
  const start: Group = {
    id,
    name,
    emoji,
    color,
    imageId: null,
    imageUrl: null,
    currency,
    defaultSplit: { mode: "equal" },
    me: me.id,
    members: [
      {
        ...me,
        emoji: state.profile?.emoji ?? null,
        color: state.profile?.color ?? defaultColor(me.id),
        imageId: state.profile?.imageId ?? null,
        account: true,
        owner: true,
        archived: false,
        personId: null,
        balance: 0,
        used: false,
      },
    ],
    entryCount: 0,
    ruleCount: 0,
    version: 1,
    revision: 1,
    activityCount: 1,
    lastActivityAt: at,
    lastActivityId: id,
    unread: 0,
    toConfirm: 0,
    pinned: false,
    archived: false,
    muted: false,
    createdAt: at,
  };
  const all = members.reduce(
    (group, member) => withMember(group, member, state.groups),
    start,
  );
  return { ...all, version: 1 };
}

function editGroup(
  state: AppState,
  id: GroupId,
  edit: (group: Group) => Group,
): AppState {
  const group = state.groups[id];
  if (!group) return state;
  const next = edit(group);
  if (next === group) return state;
  return { ...state, groups: { ...state.groups, [id]: next } };
}

/** Replaces one entry; `after` null takes it out of the list. */
function editEntry(
  state: AppState,
  groupId: GroupId,
  entryId: Ulid,
  at: IsoTime,
  edit: (held: Entry | null, group: Group) => Entry | null,
): AppState {
  const group = state.groups[groupId];
  if (!group) return state;
  const list = state.entries[groupId] ?? {};
  const held = list[entryId] ?? null;
  const after = edit(held, group);
  if (after === held) return state;
  return {
    ...state,
    groups: {
      ...state.groups,
      [groupId]: record(countEntry(group, held, after), at),
    },
    entries: {
      ...state.entries,
      [groupId]: after ? { ...list, [entryId]: after } : without(list, entryId),
    },
  };
}

/** Who I am, and what of it stands in my groups. */
export function withProfile(state: AppState, profile: Profile): AppState {
  const old = state.profile;
  const isSame =
    old?.name === profile.name &&
    old.emoji === profile.emoji &&
    old.color === profile.color &&
    (old.imageId ?? null) === profile.imageId;
  if (isSame) return { ...state, profile };
  const { emoji, color, imageId } = profile;
  const groups = Object.entries(state.groups).map(([id, group]) => {
    const members = group.members.map((member) => {
      if (member.id !== group.me) return member;
      const name = member.name === old?.name ? profile.name : member.name;
      return { ...member, name, emoji, color, imageId };
    });
    const { version, revision } = group;
    return [
      id,
      { ...group, members, version: version + 1, revision: revision + 1 },
    ];
  });
  return { ...state, profile, groups: Object.fromEntries(groups) };
}

/**
 * The state after a mutation, with the numbers the server will give, so that what is queued next fits.
 * A mutation that finds nothing to change, or that has already happened, returns the same state.
 */
export function apply(state: AppState, mutation: Mutation): AppState {
  const at = timeOf(mutation.id);
  switch (mutation.kind) {
    case "profile.put":
      // The photo has operations of its own.
      return withProfile(state, {
        ...mutation.profile,
        imageId: state.profile?.imageId ?? null,
      });
    case "group.create": {
      const { group } = mutation;
      if (state.groups[group.id]) return state;
      return {
        ...state,
        groups: { ...state.groups, [group.id]: newGroup(group, state, at) },
        entries: { ...state.entries, [group.id]: {} },
      };
    }
    case "group.update": {
      const patch = without(mutation.patch, "version");
      return editGroup(state, mutation.groupId, (group) => ({
        ...record(group, at),
        ...patch,
        version: group.version + 1,
      }));
    }
    case "group.link": {
      const { seen, ...flags } = mutation.patch;
      return editGroup(state, mutation.groupId, (group) => ({
        ...group,
        ...flags,
        unread:
          seen === undefined
            ? group.unread
            : Math.max(0, Math.min(group.unread, group.activityCount - seen)),
      }));
    }
    case "group.image":
      return editGroup(state, mutation.groupId, (group) => ({
        ...record(group, at),
        imageId: mutation.blobId,
        imageUrl: null,
        version: group.version + 1,
      }));
    case "member.add":
      return editGroup(state, mutation.groupId, (group) => {
        const next = withMember(group, mutation.member, state.groups);
        return next === group ? group : record(next, at);
      });
    case "member.rename":
      return editGroup(state, mutation.groupId, (group) => ({
        ...record(group, at),
        members: group.members.map((member) =>
          member.id === mutation.memberId
            ? { ...member, name: mutation.name }
            : member,
        ),
        version: group.version + 1,
      }));
    case "entry.create":
      return editEntry(
        state,
        mutation.groupId,
        mutation.entry.id,
        at,
        (held, group) =>
          held ?? newEntry(mutation.entry, mutation.entry.id, group, at),
      );
    case "entry.update":
      return editEntry(
        state,
        mutation.groupId,
        mutation.entryId,
        at,
        (held, group) => {
          if (!held || sameEntry(held, mutation.update)) return held;
          return {
            ...held,
            ...entryInput(mutation.update),
            ...shares(mutation.update, held.id),
            version: held.version + 1,
            baseCurrency: group.currency,
            confirmed: confirmation(mutation.update, group),
            updatedBy: me(group),
            updatedAt: at,
          };
        },
      );
    case "entry.delete":
      return editEntry(
        state,
        mutation.groupId,
        mutation.entryId,
        at,
        () => null,
      );
    case "entry.restore":
      return editEntry(
        state,
        mutation.groupId,
        mutation.entry.id,
        at,
        (held) =>
          held ?? {
            ...mutation.entry,
            version: mutation.entry.version + 1,
            deletedAt: null,
          },
      );
    case "entry.confirm":
      return editEntry(state, mutation.groupId, mutation.entryId, at, (held) =>
        held?.confirmed === false ? { ...held, confirmed: true } : held,
      );
    case "entry.image":
      return editEntry(state, mutation.groupId, mutation.entryId, at, (held) =>
        held && held.imageId !== mutation.blobId
          ? { ...held, imageId: mutation.blobId }
          : held,
      );
  }
}

function shares(input: EntryInput, id: Ulid): Pick<Entry, "paid" | "shares"> {
  const { paid, shares } = effect({ ...input, id });
  return { paid, shares };
}

/** The confirmed state after an answer. What is older than the state itself is ignored. */
export function merge(state: AppState, receipt: Receipt): AppState {
  let next = state;
  if (receipt.profile) next = { ...next, profile: receipt.profile };
  if (receipt.group) next = mergeGroup(next, receipt.group);
  if (receipt.entry) next = mergeEntry(next, receipt.entry);
  return next;
}

export function mergeGroup(state: AppState, group: Group): AppState {
  const held = state.groups[group.id];
  if (held && held.revision > group.revision) return state;
  return { ...state, groups: { ...state.groups, [group.id]: group } };
}

function mergeEntry(
  state: AppState,
  { groupId, result }: NonNullable<Receipt["entry"]>,
): AppState {
  const { entry, balances } = result;
  const entries = state.entries[groupId] ?? {};
  const held = entries[entry.id];
  const group = state.groups[groupId];
  if (held && held.version > entry.version) return state;
  const isLive = entry.deletedAt === null;
  const next = {
    ...state,
    entries: {
      ...state.entries,
      [groupId]: isLive
        ? { ...entries, [entry.id]: entry }
        : without(entries, entry.id),
    },
  };
  if (!group || group.revision >= balances.revision) return next;
  const members = group.members.map((member) => {
    const balance = balances.members[member.id] ?? member.balance;
    return {
      ...member,
      balance,
      used: member.used || membersOf(entry).includes(member.id),
      archived: member.archived && balance === 0,
    };
  });
  const counted: Group = {
    ...group,
    members,
    revision: balances.revision,
    entryCount: group.entryCount + (isLive ? 1 : 0) - (held ? 1 : 0),
    toConfirm: countToConfirm(group, held ?? null, isLive ? entry : null),
    lastActivityAt:
      entry.updatedAt > group.lastActivityAt
        ? entry.updatedAt
        : group.lastActivityAt,
  };
  return { ...next, groups: { ...next.groups, [groupId]: counted } };
}

/** One mutation instead of two that have not been sent yet, or null when both are needed. */
export function coalesce(earlier: Mutation, later: Mutation): Mutation | null {
  if (earlier.scope !== later.scope) return null;
  if (earlier.kind === "entry.create" && later.kind === "entry.update") {
    if (earlier.entry.id !== later.entryId) return null;
    const { id, baseCurrency } = earlier.entry;
    const entry = { ...entryInput(later.update), id, baseCurrency };
    return { ...earlier, entry };
  }
  if (earlier.kind !== later.kind) return null;
  switch (later.kind) {
    case "profile.put":
      return { ...later, id: earlier.id };
    case "group.update": {
      const first = (earlier as typeof later).patch;
      const patch = { ...first, ...later.patch, version: first.version };
      return { ...later, id: earlier.id, patch };
    }
    case "group.link": {
      const patch = { ...(earlier as typeof later).patch, ...later.patch };
      return { ...later, id: earlier.id, patch };
    }
    case "group.image":
      return { ...later, id: earlier.id };
    case "member.rename":
      return (earlier as typeof later).memberId === later.memberId
        ? { ...later, id: earlier.id }
        : null;
    case "entry.image":
      return (earlier as typeof later).entryId === later.entryId
        ? { ...later, id: earlier.id }
        : null;
    case "entry.update": {
      const first = earlier as typeof later;
      if (first.entryId !== later.entryId) return null;
      const update = { ...later.update, version: first.update.version };
      return { ...later, id: earlier.id, update };
    }
    default:
      return null;
  }
}

/** What takes a mutation back, seen from the state before it. Null: there is no way back. */
export function inverse(before: AppState, mutation: Mutation): Mutation | null {
  const { scope } = mutation;
  const id = ulid();
  if (mutation.kind === "profile.put") {
    if (!before.profile) return null;
    return { id, scope, kind: "profile.put", profile: before.profile };
  }
  if (mutation.kind === "group.create") return null;
  const { groupId } = mutation;
  const group = before.groups[groupId];
  if (!group) return null;
  const entry = (entryId: Ulid) => before.entries[groupId]?.[entryId];

  switch (mutation.kind) {
    case "group.update": {
      const fields = Object.keys(mutation.patch) as (keyof Group)[];
      const old = Object.fromEntries(
        fields.map((field) => [field, group[field]]),
      );
      const patch = { ...old, version: group.version + 1 };
      return { id, scope, kind: "group.update", groupId, patch };
    }
    case "group.image":
      return {
        id,
        scope,
        kind: "group.image",
        groupId,
        blobId: group.imageId,
      };
    case "member.rename": {
      const { memberId } = mutation;
      const name = nameOf(group, memberId);
      if (name === undefined) return null;
      return { id, scope, kind: "member.rename", groupId, memberId, name };
    }
    case "entry.create": {
      const entryId = mutation.entry.id;
      return { id, scope, kind: "entry.delete", groupId, entryId, version: 1 };
    }
    case "entry.update": {
      const { entryId } = mutation;
      const held = entry(entryId);
      if (!held || sameEntry(held, mutation.update)) return null;
      const update = { ...entryInput(held), version: held.version + 1 };
      return { id, scope, kind: "entry.update", groupId, entryId, update };
    }
    case "entry.delete": {
      const held = entry(mutation.entryId);
      if (!held) return null;
      const deleted = {
        ...held,
        version: held.version + 1,
        deletedAt: timeOf(mutation.id),
      };
      return { id, scope, kind: "entry.restore", groupId, entry: deleted };
    }
    case "entry.restore": {
      const { id: entryId, version } = mutation.entry;
      return {
        id,
        scope,
        kind: "entry.delete",
        groupId,
        entryId,
        version: version + 1,
      };
    }
    case "entry.image": {
      const { entryId } = mutation;
      const held = entry(entryId);
      if (!held) return null;
      return {
        id,
        scope,
        kind: "entry.image",
        groupId,
        entryId,
        blobId: held.imageId,
      };
    }
    default:
      return null;
  }
}

function nameOf(group: Group, member: MemberId): string | undefined {
  return group.members.find(({ id }) => id === member)?.name;
}
