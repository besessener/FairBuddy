import { beforeEach, describe, expect, it } from "vitest";

import type { AppState, Entry, Group, Mutation } from "../client";
import { ulid } from "../ulid";
import {
  ADA,
  BEN,
  change,
  entry,
  G,
  groupInput,
  input,
  MIA,
  payment,
  PROFILE,
} from "./fixtures.mjs";
import {
  apply,
  coalesce,
  EMPTY_STATE,
  inverse,
  isoTime,
  knownMember,
  me,
  merge,
  waitsForMe,
  without,
  withProfile,
} from "./rules";
import { timeOf } from "../domain/ids";

const H = "01JGGR0VP00000000000000002";
let state: AppState;

const run = (...mutations: Mutation[]) => {
  state = mutations.reduce(apply, state);
  return state;
};
const group = (id = G) => state.groups[id] as Group;
const balances = () => group().members.map(({ balance }) => balance);
const counters = ({ version, revision, activityCount, entryCount }: Group) => ({
  version,
  revision,
  activityCount,
  entryCount,
});
const create = (more = {}) =>
  change({ kind: "entry.create", groupId: G, entry: entry(more) });
const idOf = (mutation: Mutation) =>
  mutation.kind === "entry.create" ? mutation.entry.id : "";
const held = (id: string) => state.entries[G]?.[id] as Entry;
const update = (entryId: string, version: number, more = {}) =>
  change({
    kind: "entry.update",
    groupId: G,
    entryId,
    update: { ...input(more), version },
  });

beforeEach(() => {
  state = EMPTY_STATE;
  run(
    change({ kind: "profile.put", profile: PROFILE }),
    change({ kind: "group.create", group: groupInput() }),
  );
});

describe("small things", () => {
  it("writes times like the server", () => {
    const at = Date.parse("2026-06-15T18:00:00.999Z");
    expect(isoTime(at)).toBe("2026-06-15T18:00:00Z");
    expect(timeOf("01KV5BJH80ZMPC2A7FPAW745YF")).toBe("2026-06-15T10:00:00Z");
  });

  it("leaves one key out of a copy", () => {
    const all = { a: 1, b: 2 };
    expect(without(all, "a")).toEqual({ b: 2 });
    expect(all).toEqual({ a: 1, b: 2 });
  });
});

describe("a new group", () => {
  it("has me with my look, and open spots", () => {
    expect(group()).toMatchObject({
      name: "Lisbon",
      me: ADA,
      defaultSplit: { mode: "equal" },
      imageId: null,
      unread: 0,
      pinned: false,
      archived: false,
      ruleCount: 0,
    });
    expect(counters(group())).toEqual({
      version: 1,
      revision: 1,
      activityCount: 1,
      entryCount: 0,
    });
    const [ada, ben] = group().members;
    expect(ada).toMatchObject({
      name: "Ada",
      emoji: "🦊",
      color: "sky",
      account: true,
      owner: true,
      personId: null,
    });
    expect(ben).toMatchObject({
      name: "Ben",
      emoji: null,
      account: false,
      owner: false,
      balance: 0,
    });
    expect(state.entries[G]).toEqual({});
    expect(me(group())).toEqual({ id: ADA, name: "Ada" });
  });

  it("is made once", () => {
    const before = state;
    run(change({ kind: "group.create", group: groupInput({ name: "x" }) }));
    expect(state).toBe(before);
  });

  it("brings people I share a group with, but nobody else", () => {
    const members = group().members.map((member) =>
      member.id === BEN
        ? { ...member, account: true, personId: "b", emoji: "🐻" }
        : member,
    );
    state = { ...state, groups: { [G]: { ...group(), members } } };
    const known = (memberId: string) => ({ groupId: G, memberId });
    const [one, two, three] = [ulid(), ulid(), ulid()];
    const make = change({
      kind: "group.create",
      group: groupInput({
        id: H,
        members: [
          { id: one, name: "Benni", known: known(BEN) },
          { id: two, name: "Mia", known: known(MIA) },
          { id: three, name: "Kim" },
        ],
      }),
    });
    run(make);
    expect(group(H).members.slice(1)).toMatchObject([
      { id: one, name: "Benni", account: true, personId: "b", emoji: "🐻" },
      { id: two, name: "Mia", account: false, personId: null, emoji: null },
      { id: three, name: "Kim", account: false },
    ]);
    expect(group(H).version).toBe(1);
    const mine = { id: one, name: "x", known: known(ADA) };
    expect(knownMember(mine, state.groups)).toBeNull();
    const nowhere = {
      id: one,
      name: "x",
      known: { groupId: H + "x", memberId: BEN },
    };
    expect(knownMember(nowhere, state.groups)).toBeNull();
  });
});

describe("my profile", () => {
  it("changes my look everywhere, and my name where it was the same", () => {
    run(
      change({
        kind: "group.create",
        group: groupInput({ id: H, me: { id: ADA, name: "Boss" } }),
      }),
      change({
        kind: "profile.put",
        profile: { ...PROFILE, name: "Adele", emoji: "🐙", color: "mint" },
      }),
    );
    expect(group().members[0]).toMatchObject({
      name: "Adele",
      emoji: "🐙",
      color: "mint",
    });
    expect(group().members[1]?.name).toBe("Ben");
    expect(group(H).members[0]).toMatchObject({ name: "Boss", emoji: "🐙" });
    expect(counters(group())).toMatchObject({
      version: 2,
      revision: 2,
      activityCount: 1,
    });
  });

  it.each([{ name: "x" }, { emoji: "🐙" }, { color: "mint" as const }])(
    "with %o reaches the groups",
    (look) => {
      run(change({ kind: "profile.put", profile: { ...PROFILE, ...look } }));
      expect(group().version).toBe(2);
    },
  );

  it("does not touch my photo, which has operations of its own", () => {
    state = withProfile(state, { ...PROFILE, imageId: "photo" });
    expect(group().members.map(({ imageId }) => imageId)).toEqual([
      "photo",
      null,
      null,
    ]);
    expect(group().version).toBe(2);
    const profile = { ...PROFILE, emoji: "🐙", imageId: "other" };
    run(change({ kind: "profile.put", profile }));
    expect(state.profile?.imageId).toBe("photo");
    expect(group().members[0]).toMatchObject({ emoji: "🐙", imageId: "photo" });
  });

  it("leaves groups alone when only my currency changes", () => {
    const before = group();
    run(
      change({ kind: "profile.put", profile: { ...PROFILE, currency: "USD" } }),
    );
    expect(state.profile?.currency).toBe("USD");
    expect(group()).toBe(before);
  });
});

describe("group settings", () => {
  it("raise the version", () => {
    run(
      change({
        kind: "group.update",
        groupId: G,
        patch: { name: "Porto", version: 1 },
      }),
    );
    expect(group().name).toBe("Porto");
    expect(counters(group())).toMatchObject({
      version: 2,
      revision: 2,
      activityCount: 2,
    });
    run(change({ kind: "group.image", groupId: G, blobId: "blob" }));
    expect(group()).toMatchObject({
      imageId: "blob",
      imageUrl: null,
      version: 3,
      revision: 3,
    });
    run(
      change({
        kind: "member.rename",
        groupId: G,
        memberId: BEN,
        name: "Benni",
      }),
    );
    expect(group().members.map(({ name }) => name)).toEqual([
      "Ada",
      "Benni",
      "Mia",
    ]);
    expect(counters(group())).toMatchObject({ version: 4, activityCount: 4 });
  });

  it("add a member once", () => {
    const member = { id: ulid(), name: "Kim" };
    const add = () => change({ kind: "member.add", groupId: G, member });
    run(add());
    expect(group().members).toHaveLength(4);
    expect(counters(group())).toMatchObject({ version: 2, revision: 2 });
    const before = state;
    run(add());
    expect(state).toBe(before);
  });

  it("that are only mine count nothing", () => {
    state = {
      ...state,
      groups: { [G]: { ...group(), unread: 5, activityCount: 9 } },
    };
    const link = (patch: object) =>
      run(change({ kind: "group.link", groupId: G, patch }));
    link({ pinned: true });
    expect(group()).toMatchObject({ pinned: true, unread: 5, revision: 1 });
    link({ seen: 7 });
    expect(group()).toMatchObject({ pinned: true, unread: 2 });
    link({ seen: 1 });
    expect(group().unread).toBe(2);
    link({ seen: 20 });
    expect(group().unread).toBe(0);
    expect(group()).not.toHaveProperty("seen");
  });

  it("of a group that is gone do nothing", () => {
    const before = state;
    run(
      change({ kind: "group.link", groupId: H, patch: { pinned: true } }),
      change({ kind: "entry.create", groupId: H, entry: entry() }),
    );
    expect(state).toBe(before);
  });
});

describe("entries", () => {
  it("move balances and counters, and the other way when deleted", () => {
    const make = create({ amount: 3000 });
    run(make);
    expect(balances()).toEqual([2000, -1000, -1000]);
    expect(counters(group())).toEqual({
      version: 1,
      revision: 2,
      activityCount: 2,
      entryCount: 1,
    });
    expect(group().members.map(({ used }) => used)).toEqual([true, true, true]);
    expect(held(idOf(make))).toMatchObject({
      version: 1,
      baseCurrency: "EUR",
      paid: { [ADA]: 3000 },
      shares: { [ADA]: 1000, [BEN]: 1000, [MIA]: 1000 },
      confirmed: null,
      ruleId: null,
      imageId: null,
      createdBy: { id: ADA, name: "Ada" },
      createdAt: timeOf(make.id),
      updatedBy: null,
      updatedAt: timeOf(make.id),
      deletedAt: null,
    });
    const before = state;
    run(change({ ...make }));
    expect(state).toBe(before);

    const entryId = idOf(make);
    run(change({ kind: "entry.delete", groupId: G, entryId, version: 1 }));
    expect(balances()).toEqual([0, 0, 0]);
    expect(counters(group())).toMatchObject({ entryCount: 0, revision: 3 });
    expect(state.entries[G]).toEqual({});
    const gone = state;
    run(change({ kind: "entry.delete", groupId: G, entryId, version: 1 }));
    expect(state).toBe(gone);
  });

  it("change with their balances", () => {
    const make = create({ amount: 3000 });
    const id = idOf(make);
    run(make, update(id, 1, { amount: 600, title: "Snack" }));
    expect(balances()).toEqual([400, -200, -200]);
    expect(held(id)).toMatchObject({
      title: "Snack",
      version: 2,
      paid: { [ADA]: 600 },
      updatedBy: { id: ADA },
    });
    expect(counters(group())).toMatchObject({ entryCount: 1, revision: 3 });
    const before = state;
    run(
      update(id, 2, { amount: 600, title: "Snack" }),
      update("01JGN0THING000000000000000", 1),
    );
    expect(state).toBe(before);
  });

  it("come back with the next version", () => {
    const make = create();
    const id = idOf(make);
    run(make);
    const before = held(id);
    run(change({ kind: "entry.delete", groupId: G, entryId: id, version: 1 }));
    const deleted = {
      ...before,
      version: 2,
      deletedAt: "2026-06-15T10:00:00Z",
    };
    const restore = change({
      kind: "entry.restore",
      groupId: G,
      entry: deleted,
    });
    run(restore);
    expect(held(id)).toMatchObject({ version: 3, deletedAt: null });
    expect(balances()).toEqual([2000, -1000, -1000]);
    const restored = state;
    run(restore);
    expect(state).toBe(restored);
  });

  it("get a photo without a new version", () => {
    const make = create();
    const id = idOf(make);
    const set = (blobId: string | null) =>
      change({ kind: "entry.image", groupId: G, entryId: id, blobId });
    run(make, set("blob"));
    expect(held(id)).toMatchObject({ imageId: "blob", version: 1 });
    const before = state;
    run(set("blob"));
    expect(state).toBe(before);
    run(set(null));
    expect(held(id).imageId).toBeNull();
    const id2 = "01JGN0THING000000000000000";
    const same = state;
    run(change({ kind: "entry.image", groupId: G, entryId: id2, blobId: "x" }));
    expect(state).toBe(same);
  });

  it("that are payments wait for a receiver with an account", () => {
    const members = group().members.map((member) => ({
      ...member,
      account: member.id !== MIA,
    }));
    state = { ...state, groups: { [G]: { ...group(), members } } };
    const [toBen, toMia, toMe] = [
      create(payment(ADA, BEN, 100)),
      create(payment(ADA, MIA, 100)),
      create(payment(BEN, ADA, 100)),
    ];
    run(toBen, toMia, toMe);
    expect(held(idOf(toBen)).confirmed).toBe(false);
    expect(held(idOf(toMia)).confirmed).toBe(true);
    expect(held(idOf(toMe)).confirmed).toBe(true);
    const confirm = (entryId: string) =>
      change({ kind: "entry.confirm", groupId: G, entryId });
    run(confirm(idOf(toBen)));
    expect(held(idOf(toBen))).toMatchObject({ confirmed: true, version: 1 });
    const before = state;
    const plain = create();
    run(confirm(idOf(toBen)), plain, confirm(idOf(plain)));
    expect(held(idOf(plain)).confirmed).toBeNull();
    expect(before.groups[G]?.revision).toBe(group().revision - 1);
  });
});

describe("payments that wait for me", () => {
  const waiting = () => {
    const make = create(payment(BEN, ADA, 100));
    run(make);
    const id = idOf(make);
    const entries = {
      ...state.entries,
      [G]: { ...state.entries[G], [id]: { ...held(id), confirmed: false } },
    };
    const groups = { [G]: { ...group(), toConfirm: 1 } };
    state = { ...state, entries, groups };
    return id;
  };

  it("are counted until they are confirmed, changed or deleted", () => {
    const start = state;
    for (const kind of ["entry.confirm", "entry.delete"] as const) {
      state = start;
      const entryId = waiting();
      const done = { kind, groupId: G, entryId, version: 1 };
      run(change(done));
      expect(group().toConfirm, kind).toBe(0);
    }
    expect(waitsForMe(null, ADA)).toBe(false);
  });

  it("are counted when the server tells about one", () => {
    const entryId = waiting();
    const told = (confirmed: boolean | null, revision: number) =>
      merge(state, {
        entry: {
          groupId: G,
          result: {
            entry: { ...held(entryId), id: ulid(), confirmed },
            balances: { revision, members: {} },
          },
        },
      });
    expect(told(false, 90).groups[G]?.toConfirm).toBe(2);
    expect(told(true, 90).groups[G]?.toConfirm).toBe(1);
  });

  it("are no concern of others", () => {
    const entry = held(waiting());
    expect(waitsForMe(entry, ADA)).toBe(true);
    expect(waitsForMe(entry, BEN)).toBe(false);
    expect(waitsForMe({ ...entry, confirmed: true }, ADA)).toBe(false);
  });
});

describe("the answer of the server", () => {
  const result = (id: string, change: Partial<Entry>, revision: number) => ({
    entry: {
      groupId: G,
      result: {
        entry: { ...held(id), ...change },
        balances: { revision, members: { [ADA]: 7, [BEN]: -7 } },
      },
    },
  });

  it("replaces what is older, never what is newer", () => {
    const newer = { ...group(), revision: 5, name: "New" };
    state = merge(state, { group: newer });
    expect(group().name).toBe("New");
    const before = state;
    expect(merge(state, { group: { ...newer, revision: 4 } })).toBe(before);
    state = merge(state, { group: { ...newer, name: "Newer" } });
    expect(group().name).toBe("Newer");
    state = merge(state, { profile: { ...PROFILE, name: "x" } });
    expect(state.profile?.name).toBe("x");
    expect(merge(state, {})).toBe(state);
  });

  it("brings balances of the whole group with an entry", () => {
    const make = create();
    const id = idOf(make);
    run(make);
    const at = "2036-01-01T00:00:00Z";
    state = merge(state, result(id, { version: 2, updatedAt: at }, 9));
    expect(held(id).version).toBe(2);
    expect(balances()).toEqual([7, -7, -1000]);
    expect(group()).toMatchObject({
      revision: 9,
      entryCount: 1,
      lastActivityAt: at,
    });
    const old = merge(state, result(id, { version: 1 }, 10));
    expect(old).toBe(state);
    const late = merge(state, result(id, { version: 3, title: "x" }, 9));
    expect(late.entries[G]?.[id]?.title).toBe("x");
    expect(late.groups[G]).toBe(group());
  });

  it("counts an entry that is new here, or gone", () => {
    const make = create();
    run(make);
    const id = idOf(make);
    const answer = result(id, {}, 9);
    state = { ...state, entries: {} };
    state = merge(state, answer);
    expect(group()).toMatchObject({ entryCount: 2 });
    expect(held(id)).toBeDefined();
    state = merge(state, result(id, { deletedAt: "2026-06-15T10:00:00Z" }, 10));
    expect(group()).toMatchObject({ entryCount: 1, revision: 10 });
    expect(state.entries[G]).toEqual({});
  });

  it("does not need the group", () => {
    const make = create();
    run(make);
    const answer = result(idOf(make), {}, 9);
    const next = merge({ ...state, groups: {} }, answer);
    expect(next.groups).toEqual({});
    expect(next.entries[G]).toHaveProperty(idOf(make));
  });
});

describe("two unsent changes", () => {
  const link = (patch: object, groupId = G) =>
    change({ kind: "group.link", groupId, patch });

  it("become one with the id of the first", () => {
    const rename = (memberId: string, name: string) =>
      change({ kind: "member.rename", groupId: G, memberId, name });
    const image = (entryId: string, blobId: string) =>
      change({ kind: "entry.image", groupId: G, entryId, blobId });
    const patch = (values: object) =>
      change({
        kind: "group.update",
        groupId: G,
        patch: { version: 1, ...values },
      });
    const profile = (name: string) =>
      change({ kind: "profile.put", profile: { ...PROFILE, name } });
    const photo = (blobId: string) =>
      change({ kind: "group.image", groupId: G, blobId });
    const pairs: [Mutation, Mutation, object][] = [
      [profile("a"), profile("b"), { profile: { name: "b" } }],
      [
        patch({ name: "a", emoji: "🐙" }),
        patch({ version: 2, name: "b" }),
        { patch: { version: 1, name: "b", emoji: "🐙" } },
      ],
      [
        link({ pinned: true }),
        link({ seen: 3 }),
        { patch: { pinned: true, seen: 3 } },
      ],
      [photo("a"), photo("b"), { blobId: "b" }],
      [rename(BEN, "a"), rename(BEN, "b"), { memberId: BEN, name: "b" }],
      [image("e", "a"), image("e", "b"), { entryId: "e", blobId: "b" }],
      [
        update("e", 4, { title: "a" }),
        update("e", 5, { title: "b" }),
        { update: { title: "b", version: 4 } },
      ],
    ];
    for (const [first, second, expected] of pairs) {
      const one = coalesce(first, second);
      expect(one).toMatchObject({ ...expected, id: first.id });
      expect(one?.kind).toBe(first.kind);
    }
  });

  it("are one new entry when it was changed before it was sent", () => {
    const make = create({ title: "a", baseCurrency: "EUR" });
    const id = idOf(make);
    const one = coalesce(make, update(id, 1, { title: "b" }));
    expect(one).toMatchObject({
      id: make.id,
      kind: "entry.create",
      entry: { id, title: "b", baseCurrency: "EUR" },
    });
    expect((one as { entry: object }).entry).not.toHaveProperty("version");
    expect(coalesce(make, update("other", 1))).toBeNull();
  });

  it("stay two when they are about different things", () => {
    const rename = (memberId: string) =>
      change({ kind: "member.rename", groupId: G, memberId, name: "x" });
    const image = (entryId: string) =>
      change({ kind: "entry.image", groupId: G, entryId, blobId: "x" });
    const remove = () =>
      change({ kind: "entry.delete", groupId: G, entryId: "e", version: 1 });
    expect(coalesce(rename(BEN), rename(MIA))).toBeNull();
    expect(coalesce(image("a"), image("b"))).toBeNull();
    expect(coalesce(update("a", 1), update("b", 1))).toBeNull();
    expect(coalesce(update("a", 1), image("a"))).toBeNull();
    expect(coalesce(remove(), remove())).toBeNull();
    expect(coalesce(create(), create())).toBeNull();
    expect(coalesce(link({ seen: 1 }), link({ seen: 1 }, H))).toBeNull();
  });
});

describe("the way back", () => {
  it("leads to the same content", () => {
    const make = create({ title: "Pizza" });
    const id = idOf(make);
    run(make);
    const deleted = {
      ...held(id),
      id: "01JGENTRY0000000000000DEAD",
      version: 2,
    };
    const all: Mutation[] = [
      change({
        kind: "profile.put",
        profile: { ...PROFILE, name: "Adele", color: "mint" },
      }),
      change({
        kind: "group.update",
        groupId: G,
        patch: { version: 1, name: "Porto", emoji: "🐙" },
      }),
      change({ kind: "group.image", groupId: G, blobId: "blob" }),
      change({
        kind: "member.rename",
        groupId: G,
        memberId: BEN,
        name: "Benni",
      }),
      create({ title: "Taxi" }),
      update(id, 1, { title: "Pasta", amount: 100 }),
      change({ kind: "entry.delete", groupId: G, entryId: id, version: 1 }),
      change({ kind: "entry.restore", groupId: G, entry: deleted }),
      change({ kind: "entry.image", groupId: G, entryId: id, blobId: "blob" }),
    ];
    const content = ({ profile, groups, entries }: AppState) => ({
      profile,
      groups: Object.values(groups).map(
        ({ name, emoji, imageId, members, entryCount }) => ({
          name,
          emoji,
          imageId,
          entryCount,
          members: members.map(({ name, color, balance }) => ({
            name,
            color,
            balance,
          })),
        }),
      ),
      entries: Object.values(entries[G] ?? {}).map(
        ({ id, title, amount, imageId, deletedAt }) => ({
          id,
          title,
          amount,
          imageId,
          deletedAt,
        }),
      ),
    });
    for (const mutation of all) {
      const after = apply(state, mutation);
      expect(content(after), mutation.kind).not.toEqual(content(state));
      const back = inverse(state, mutation)!;
      expect(back.scope).toBe(mutation.scope);
      expect(back.id).not.toBe(mutation.id);
      expect(content(apply(after, back)), mutation.kind).toEqual(
        content(state),
      );
    }
  });

  it("carries the version that is stored by then", () => {
    const make = create();
    const id = idOf(make);
    run(make, update(id, 1, { title: "x" }));
    expect(inverse(state, make)).toMatchObject({ version: 1 });
    expect(inverse(state, update(id, 2, { title: "y" }))).toMatchObject({
      update: { version: 3, title: "x" },
    });
    const remove = change({
      kind: "entry.delete",
      groupId: G,
      entryId: id,
      version: 2,
    });
    expect(inverse(state, remove)).toMatchObject({
      entry: { version: 3, deletedAt: timeOf(remove.id) },
    });
    const restore = change({
      kind: "entry.restore",
      groupId: G,
      entry: { ...held(id), version: 3 },
    });
    expect(inverse(state, restore)).toMatchObject({ entryId: id, version: 4 });
    const patch = change({
      kind: "group.update",
      groupId: G,
      patch: { version: 1, name: "x" },
    });
    expect(inverse(state, patch)).toMatchObject({
      patch: { version: 2, name: "Lisbon" },
    });
  });

  it("does not exist for some, or without what was there before", () => {
    const make = create();
    const id = idOf(make);
    const none: Mutation[] = [
      change({ kind: "group.create", group: groupInput({ id: H }) }),
      change({ kind: "member.add", groupId: G, member: { id, name: "x" } }),
      change({ kind: "group.link", groupId: G, patch: { pinned: true } }),
      change({ kind: "entry.confirm", groupId: G, entryId: id }),
      change({ kind: "group.image", groupId: H, blobId: null }),
      change({ kind: "member.rename", groupId: G, memberId: id, name: "x" }),
      change({ kind: "entry.delete", groupId: G, entryId: id, version: 1 }),
      change({ kind: "entry.image", groupId: G, entryId: id, blobId: "x" }),
      update(id, 1),
    ];
    for (const mutation of none) {
      expect(inverse(state, mutation), mutation.kind).toBeNull();
    }
    run(make);
    expect(inverse(state, update(id, 1))).toBeNull(); // nothing changed
    const profile = change({ kind: "profile.put", profile: PROFILE });
    expect(inverse(EMPTY_STATE, profile)).toBeNull();
  });
});
