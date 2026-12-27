import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Group, GroupView, NewEntry, RuleInput } from "../client";
import { setClock } from "../clock";
import { occurrenceId } from "../domain/schedule";
import { ulid } from "../ulid";
import { memoryDatabase } from "./database";
import {
  ADA,
  BEN,
  entry,
  G,
  groupInput,
  input,
  JPEG,
  MIA,
  payment,
  PROFILE,
} from "./fixtures.mjs";
import { ApiError } from "./retry";
import { without } from "./rules";
import { createTrialApi, type TrialClient } from "./trial";
import type { GroupRow, RuleRow } from "./trialGroup";

const H = "01JGGR0VP00000000000000002";
const R = "01JGRENT000000000000000000";
let api: TrialClient;
let today: string;

beforeEach(async () => {
  today = "2026-06-15";
  setClock(() => Date.parse(`${today}T12:00:00Z`));
  api = createTrialApi(memoryDatabase());
  await api.putProfile(PROFILE);
  await api.createGroup(groupInput());
});
afterEach(() => {
  setClock(null);
  vi.restoreAllMocks();
});

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (reason: ApiError) => reason,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};
const codeOf = async (promise: Promise<unknown>) =>
  (await failure(promise)).code;
const fieldsOf = async (promise: Promise<unknown>) => {
  const { status, code, fields } = await failure(promise);
  expect({ status, code }).toEqual({ status: 422, code: "invalid" });
  return fields.map(({ path, code }) => `${path} ${code}`);
};
const limitOf = async (promise: Promise<unknown>) => {
  const { status, code, fields } = await failure(promise);
  expect({ status, code }).toEqual({ status: 409, code: "limit_reached" });
  return fields[0]?.code;
};
const read = async (group = G) =>
  ((await api.getGroup(group, { entries: 200 })) as GroupView).group;
const list = async (group = G) =>
  (await api.listEntries(group, { limit: 200 })).items;
const balances = ({ members }: Group) => members.map(({ balance }) => balance);
const told = async () =>
  (await api.listGroupActivity(G, { limit: 100 })).items.map(
    ({ type }) => type,
  );
const add = async (change: Partial<NewEntry> = {}) => {
  const made = entry(change);
  await api.createEntry(G, made);
  return made.id;
};

describe("the profile", () => {
  it("is needed first", async () => {
    const fresh = createTrialApi(memoryDatabase());
    expect((await fresh.getHome()).profile).toBeNull();
    expect(await failure(fresh.createGroup(groupInput()))).toMatchObject({
      status: 409,
      code: "profile_required",
    });
  });

  it("is checked field by field", async () => {
    const wrong = {
      name: " ",
      emoji: "",
      color: "red" as never,
      imageId: null,
      currency: "XXZ",
      hidden: Array.from({ length: 501 }, () => "x"),
    };
    const fields = await fieldsOf(api.putProfile(wrong));
    expect(fields.map((field) => field.split(" ")[0])).toEqual([
      "name",
      "emoji",
      "color",
      "currency",
      "hidden",
    ]);
    const hidden = (keys: string[]) =>
      api.putProfile({ ...PROFILE, hidden: keys });
    expect(await fieldsOf(hidden(["x".repeat(81)]))).toEqual(["hidden length"]);
    const most = Array.from({ length: 500 }, () => "🦊".repeat(80));
    expect((await hidden(most)).hidden).toHaveLength(500);
  });

  it("is normalised and copied to my spots", async () => {
    const saved = await api.putProfile({
      ...PROFILE,
      name: "  Adele ",
      emoji: "🐙",
    });
    expect(saved.name).toBe("Adele");
    expect((await read()).members[0]).toMatchObject({
      name: "Adele",
      emoji: "🐙",
    });
    expect((await api.getHome()).profile).toEqual(saved);
  });
});

describe("my photo", () => {
  it("is mine in all groups until it is replaced or removed", async () => {
    const one = await api.uploadProfileImage(JPEG);
    const before = await read();
    const mine = await api.setProfileImage(one);
    expect(mine).toEqual({ ...PROFILE, imageId: one });
    const group = await read();
    expect(group.members.map(({ imageId }) => imageId)).toEqual([
      one,
      null,
      null,
    ]);
    expect(group.version).toBe(before.version + 1);
    expect(group.activityCount).toBe(before.activityCount);
    expect(await api.setProfileImage(one)).toEqual(mine);
    expect((await read()).version).toBe(group.version);
    expect(await api.getImage(one)).not.toBeNull();

    const two = await api.uploadProfileImage(JPEG);
    await api.setProfileImage(two);
    expect(await api.getImage(one)).toBeNull();
    expect(await api.deleteProfileImage()).toEqual(PROFILE);
    expect(await api.getImage(two)).toBeNull();
    expect((await read()).members[0]).toMatchObject({
      emoji: "🦊",
      imageId: null,
    });
    expect(await api.deleteProfileImage()).toEqual(PROFILE);
  });

  it("stays when the rest of the profile changes, and comes to new groups", async () => {
    const image = await api.uploadProfileImage(JPEG);
    await api.setProfileImage(image);
    const saved = await api.putProfile({ ...PROFILE, emoji: "🐙" });
    expect(saved).toMatchObject({ emoji: "🐙", imageId: image });
    expect((await read()).members[0]?.imageId).toBe(image);
    const other = await api.createGroup(groupInput({ id: H }));
    expect(other.members[0]?.imageId).toBe(image);
  });

  it("is found by its id, others are not", async () => {
    const image = await api.uploadProfileImage(JPEG);
    const none = { urls: {}, expiresAt: "2026-06-15T13:00:00Z" };
    expect(await api.getFaces([image])).toEqual(none);
    await api.setProfileImage(image);
    const { urls } = await api.getFaces([image, ulid()]);
    expect(Object.keys(urls)).toEqual([image]);
    expect(urls[image]).toMatch(/^blob:/);
    expect(await api.getFaces([ulid()])).toEqual(none);
  });

  it("has to be small, there and a JPEG, and needs a profile", async () => {
    const huge = new Blob([new Uint8Array(65_537)]);
    expect(await codeOf(api.uploadProfileImage(huge))).toBe("too_large");
    const most = new Blob([new Uint8Array(65_536)]);
    const text = await api.uploadProfileImage(most);
    expect(await fieldsOf(api.setProfileImage(text))).toEqual([
      "imageId format",
    ]);
    expect(await codeOf(api.setProfileImage(ulid()))).toBe("image_missing");
    const fresh = createTrialApi(memoryDatabase());
    expect(await codeOf(fresh.setProfileImage(ulid()))).toBe(
      "profile_required",
    );
    expect(await codeOf(fresh.deleteProfileImage())).toBe("profile_required");
  });

  it("can be the first one of a profile from before there were photos", async () => {
    const database = memoryDatabase();
    const old = createTrialApi(database);
    await old.putProfile(PROFILE);
    await old.createGroup(groupInput());
    await database.transact(["kv", "groups"], async (transaction) => {
      const row = (await transaction.get<GroupRow>("groups", G))!;
      const members = row.group.members.map((member) =>
        without(member, "imageId"),
      );
      const group = { ...row.group, members };
      transaction.put("groups", G, { ...row, group });
      transaction.put("kv", "profile", without(PROFILE, "imageId"));
    });
    const { version } = (await old.getHome()).groups[0]!;
    await old.putProfile(PROFILE);
    expect((await old.getHome()).groups[0]?.version).toBe(version);
    const image = await old.uploadProfileImage(JPEG);
    expect((await old.setProfileImage(image)).imageId).toBe(image);
    expect((await old.getHome()).groups[0]?.members[0]?.imageId).toBe(image);
  });
});

describe("payment details", () => {
  const none = { paypal: null, bank: null, other: null };
  const bank = {
    name: "Ada Example",
    iban: "de89 3704 0044 0532 0130 00",
    bic: null,
  };

  it("are normalised and dated", async () => {
    expect(await api.getMyPaymentDetails()).toEqual(none);
    const saved = await api.putMyPaymentDetails({ ...none, bank });
    expect(saved).toEqual({
      ...none,
      bank: {
        ...bank,
        iban: "DE89370400440532013000",
        updatedAt: "2026-06-15T12:00:00Z",
        changed: false,
      },
    });
    expect(await api.getMyPaymentDetails()).toEqual(saved);
  });

  it("remember that they were others before, also after removal", async () => {
    const paypal = (handle: string) => ({ ...none, paypal: { handle } });
    await api.putMyPaymentDetails(paypal("AdaExample"));
    today = "2026-06-16";
    const same = await api.putMyPaymentDetails(paypal("AdaExample"));
    expect(same.paypal).toMatchObject({
      changed: false,
      updatedAt: "2026-06-15T12:00:00Z",
    });
    await api.putMyPaymentDetails(none);
    const other = await api.putMyPaymentDetails(paypal("AdaOther"));
    expect(other.paypal).toMatchObject({
      changed: true,
      updatedAt: "2026-06-16T12:00:00Z",
    });
  });

  it("warn of another way that comes later, not of the first ones", async () => {
    const both = { ...none, paypal: { handle: "AdaExample" }, bank };
    const first = await api.putMyPaymentDetails(both);
    expect(first).toMatchObject({
      paypal: { changed: false },
      bank: { changed: false },
    });
    const other = { text: "Cash" };
    const second = await api.putMyPaymentDetails({ ...both, other });
    expect(second).toMatchObject({ ...first, other: { changed: true } });
  });

  it("are checked", async () => {
    const wrong = api.putMyPaymentDetails({
      paypal: { handle: "a b" },
      bank: { name: "", iban: "DE00370400440532013000", bic: "x" },
      other: { text: "www.example.com" },
    });
    expect((await fieldsOf(wrong)).map((field) => field.split(" ")[0])).toEqual(
      ["paypal.handle", "bank.name", "bank.iban", "bank.bic", "other.text"],
    );
    const swiss = { ...bank, iban: "CH9300762011623852957" };
    expect(
      await fieldsOf(api.putMyPaymentDetails({ ...none, bank: swiss })),
    ).toEqual(["bank.bic bic_required"]);
    const saved = await api.putMyPaymentDetails({
      ...none,
      bank: { ...swiss, bic: "POFICHBEXXX" },
    });
    expect(saved.bank?.bic).toBe("POFICHBEXXX");
  });

  it("of others are shown to those who owe them, and are empty", async () => {
    await add({ payers: { [BEN]: 3000 } });
    const get = (member: string) => api.getMemberPaymentDetails(G, member);
    expect(await get(BEN)).toEqual(none);
    expect(await failure(get(MIA))).toMatchObject({
      status: 403,
      code: "not_owing",
    });
    expect(await codeOf(get(ulid()))).toBe("not_found");
    await add({ amount: 9000 });
    expect(await codeOf(get(BEN))).toBe("not_owing");
  });
});

describe("a group", () => {
  it("is made once", async () => {
    const again = await api.createGroup(groupInput({ name: "Other" }));
    expect(again).toMatchObject({ id: G, name: "Lisbon", revision: 1 });
    expect(await told()).toEqual(["group.created"]);
  });

  it("cannot take the id of a deleted one", async () => {
    await api.deleteGroup(G, 1);
    expect(await failure(api.createGroup(groupInput()))).toMatchObject({
      status: 409,
      code: "id_taken",
    });
  });

  it("is checked field by field", async () => {
    const spot = (id: string, name = "x") => ({ id, name });
    const wrong = groupInput({
      id: "x",
      name: "",
      emoji: "",
      color: "red" as never,
      currency: "???",
      me: spot("y"),
      members: [
        spot("z", " "),
        { ...spot(BEN), known: { groupId: G, memberId: BEN } },
        spot(BEN),
      ],
    });
    const fields = await fieldsOf(api.createGroup(wrong));
    expect(fields.map((field) => field.split(" ")[0]).sort()).toEqual([
      "color",
      "currency",
      "emoji",
      "id",
      "me.id",
      "members",
      "members.0.id",
      "members.0.name",
      "members.1.known",
      "name",
    ]);
    const crowd = (count: number) =>
      groupInput({
        id: H,
        members: Array.from({ length: count }, () => spot(ulid())),
      });
    expect(await fieldsOf(api.createGroup(crowd(50)))).toEqual([
      "members length",
    ]);
    expect((await api.createGroup(crowd(49))).members).toHaveLength(50);
  });

  it("cannot be one of more than a hundred", async () => {
    for (let count = 1; count < 100; count++) {
      await api.createGroup(groupInput({ id: ulid() }));
    }
    const more = api.createGroup(groupInput({ id: ulid() }));
    expect(await limitOf(more)).toBe("groups");
  });

  it("changes its settings", async () => {
    const changed = await api.updateGroup(G, {
      version: 1,
      name: " Porto ",
      color: "mint",
      defaultSplit: { mode: "percent", values: { [ADA]: 5000, [BEN]: 5000 } },
    });
    expect(changed).toMatchObject({
      name: "Porto",
      color: "mint",
      version: 2,
      revision: 2,
    });
    const { items } = await api.listGroupActivity(G, {});
    expect(items[0]).toMatchObject({
      type: "group.updated",
      actor: { id: ADA, name: "Ada" },
      changes: [
        { field: "name", from: "Lisbon", to: "Porto" },
        { field: "color", from: "coral", to: "mint" },
        { field: "defaultSplit", from: null, to: null },
      ],
    });
    expect(items[0]).not.toHaveProperty("before");
    // Nothing new, whatever the version.
    expect(await api.updateGroup(G, { version: 1, name: "Porto" })).toEqual(
      changed,
    );
    const error = await failure(api.updateGroup(G, { version: 1, name: "x" }));
    expect(error).toMatchObject({
      status: 409,
      code: "version_conflict",
      current: { name: "Porto", version: 2 },
    });
  });

  it("checks what is changed", async () => {
    const patch = (change: object) =>
      fieldsOf(api.updateGroup(G, { version: 1, ...change }));
    expect(await patch({ name: "" })).toHaveLength(1);
    expect(await patch({ emoji: " " })).toHaveLength(1);
    expect(await patch({ color: "red" })).toEqual(["color format"]);
    expect(await patch({ currency: "???" })).toEqual(["currency format"]);
    const split = (values: object, mode = "percent") =>
      patch({ defaultSplit: { mode, values } });
    expect(await split({ [ADA]: 9999 })).toEqual([
      "defaultSplit.values percent_sum",
    ]);
    expect(await split({ [ulid()]: 1 }, "shares")).toEqual([
      "defaultSplit.values unknown_member",
    ]);
  });

  it("keeps its currency once there is an entry", async () => {
    const change = (currency: string, version: number) =>
      api.updateGroup(G, { version, currency });
    expect((await change("USD", 1)).currency).toBe("USD");
    const id = await add({ currency: "USD" });
    expect(await failure(change("EUR", 2))).toMatchObject({
      status: 409,
      code: "currency_locked",
    });
    await api.deleteEntry(G, id, 1);
    expect((await change("EUR", 2)).currency).toBe("EUR");
    expect(await codeOf(api.restoreEntry(G, id))).toBe("currency_locked");
  });

  it("can be deleted and brought back for thirty days", async () => {
    await add({ title: "Pizza" });
    expect(await codeOf(api.deleteGroup(G, 2))).toBe("version_conflict");
    await api.deleteGroup(G, 1);
    await api.deleteGroup(G, 1);
    expect(await codeOf(api.getGroup(G))).toBe("not_found");
    today = "2026-07-15";
    const home = await api.getHome();
    expect(home.groups).toEqual([]);
    expect(home.deletedGroups).toEqual([
      {
        id: G,
        name: "Lisbon",
        emoji: "🏖️",
        color: "coral",
        purgeAt: "2026-07-15",
      },
    ]);
    const back = await api.restoreGroup(G);
    expect(back).toMatchObject({ name: "Lisbon", entryCount: 1 });
    expect(await api.restoreGroup(G)).toEqual(back);
    expect((await list()).map(({ title }) => title)).toEqual(["Pizza"]);
    expect((await told()).slice(0, 2)).toEqual([
      "group.restored",
      "group.deleted",
    ]);
  });

  it("is purged after that, with everything in it", async () => {
    const image = await api.uploadImage(G, JPEG);
    const id = await add();
    await api.setEntryImage(G, id, image);
    await api.deleteGroup(G, 1);
    today = "2026-07-16";
    expect((await api.getHome()).deletedGroups).toEqual([]);
    expect(await api.getImage(image)).toBeNull();
    expect(await codeOf(api.restoreGroup(G))).toBe("not_found");
    expect((await api.createGroup(groupInput())).entryCount).toBe(0);
    expect(await list()).toEqual([]);
  });

  it("has settings that are only mine", async () => {
    await api.updateGroupLink(G, { pinned: true, archived: true });
    expect(await read()).toMatchObject({
      pinned: true,
      archived: true,
      revision: 1,
    });
    expect(await told()).toHaveLength(1);
  });

  it("goes when I leave", async () => {
    expect(await api.removeMember(G, ADA)).toBeNull();
    expect(await codeOf(api.getGroup(G))).toBe("not_found");
    expect((await api.getHome()).deletedGroups).toEqual([]);
  });

  it("needs an account to invite somebody, and asks for none", async () => {
    const code = "account_needed";
    for (const call of [
      api.getInvite(G, false),
      api.previewInvite("x"),
      api.openInvite("x"),
      api.joinInvite("x", {} as never),
      api.getAccess(),
      api.askForAccess({ email: "ada@example.com", name: "Ada" }),
      api.getAccessRequest("x"),
      api.allowAccess("x"),
    ]) {
      expect(await failure(call)).toMatchObject({ status: 403, code });
    }
  });
});

describe("members", () => {
  const KIM = "01JGMEMBER0000000000000NEW";

  it("are added once", async () => {
    const kim = { id: KIM, name: " Kim " };
    const added = await api.addMember(G, kim);
    expect(added.members.at(-1)).toMatchObject({ name: "Kim", account: false });
    expect(await api.addMember(G, kim)).toEqual(added);
    const { items } = await api.listGroupActivity(G, {});
    expect(items[0]).toMatchObject({
      type: "member.added",
      member: { id: KIM, name: "Kim" },
    });
    expect(await fieldsOf(api.addMember(G, { id: "x", name: "" }))).toEqual([
      "id format",
      expect.stringMatching(/^name /),
    ]);
  });

  it("are at most fifty", async () => {
    for (let count = 3; count < 50; count++) {
      await api.addMember(G, { id: ulid(), name: "x" });
    }
    const more = api.addMember(G, { id: ulid(), name: "x" });
    expect(await limitOf(more)).toBe("members");
  });

  it("get other names", async () => {
    const renamed = await api.renameMember(G, BEN, "Benni ");
    expect(renamed.members[1]?.name).toBe("Benni");
    expect(await api.renameMember(G, BEN, "Benni")).toEqual(renamed);
    const { items } = await api.listGroupActivity(G, {});
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({
      type: "member.renamed",
      member: { id: BEN, name: "Benni" },
      changes: [{ field: "name", from: "Ben", to: "Benni" }],
    });
    expect(await codeOf(api.renameMember(G, KIM, "x"))).toBe("not_found");
    expect(await fieldsOf(api.renameMember(G, BEN, ""))).toHaveLength(1);
  });

  it("leave when nothing names them, else they are archived", async () => {
    const id = await add({ split: { mode: "equal", members: [ADA, BEN] } });
    expect((await api.removeMember(G, MIA))?.members).toHaveLength(2);
    expect((await api.removeMember(G, MIA))?.members).toHaveLength(2);
    expect(await failure(api.removeMember(G, BEN))).toMatchObject({
      status: 409,
      code: "spot_in_use",
    });
    await api.deleteEntry(G, id, 1);
    // A deleted entry can come back, so the spot has to stay.
    const archived = await api.removeMember(G, BEN);
    expect(archived?.members[1]).toMatchObject({ id: BEN, archived: true });
    expect(await api.removeMember(G, BEN)).toEqual(archived);
    const { items } = await api.listGroupActivity(G, {});
    expect(items[0]).toMatchObject({
      type: "member.removed",
      member: { id: BEN, name: "Ben" },
    });
    const restored = await api.restoreEntry(G, id);
    expect(restored.balances.members[BEN]).toBe(-1500);
    expect((await read()).members[1]?.archived).toBe(false);
  });

  it("are free again when a deleted entry is purged", async () => {
    const id = await add();
    await api.deleteEntry(G, id, 1);
    today = "2026-07-15";
    await api.getHome();
    expect((await read()).members[1]?.used).toBe(true);
    today = "2026-07-16";
    await api.getHome();
    expect((await read()).members[1]?.used).toBe(false);
    expect(await codeOf(api.restoreEntry(G, id))).toBe("not_found");
  });

  it("can turn out to be me", async () => {
    const claimed = await api.claimMember(G, BEN);
    expect(claimed.me).toBe(BEN);
    expect(claimed.members.map(({ name }) => name)).toEqual(["Ben", "Mia"]);
    expect(await api.claimMember(G, BEN)).toEqual(claimed);
    expect((await told())[0]).toBe("member.joined");
    await add({
      payers: { [BEN]: 3000 },
      split: { mode: "equal", members: [BEN] },
    });
    expect(await codeOf(api.claimMember(G, MIA))).toBe("spot_in_use");
    expect(await codeOf(api.claimMember(G, KIM))).toBe("not_found");
  });
});

describe("entries", () => {
  it("are created once and move the balances", async () => {
    const pizza = entry({ title: " Pizza ", amount: 3000 });
    const made = await api.createEntry(G, pizza);
    expect(made).toMatchObject({
      entry: { id: pizza.id, title: "Pizza", version: 1 },
      balances: {
        revision: 2,
        members: { [ADA]: 2000, [BEN]: -1000, [MIA]: -1000 },
      },
    });
    const again = await api.createEntry(G, { ...pizza, title: "x" });
    expect(again).toEqual(made);
    expect(balances(await read())).toEqual([2000, -1000, -1000]);
    expect(await told()).toEqual(["entry.created", "group.created"]);
  });

  it("are checked", async () => {
    const wrong = (change: Partial<NewEntry>) =>
      fieldsOf(api.createEntry(G, entry(change)));
    expect(await wrong({ id: "x" })).toEqual(["id format"]);
    expect(await wrong({ amount: 0, payers: {} })).not.toEqual([]);
    expect(await codeOf(api.createEntry(H, entry()))).toBe("not_found");
    expect(await list()).toEqual([]);
  });

  it("are refused when the group has another currency by now", async () => {
    const late = entry({ baseCurrency: "CHF" });
    expect(await codeOf(api.createEntry(G, late))).toBe("currency_locked");
    expect(await codeOf(api.importEntries(G, [late]))).toBe("currency_locked");
    expect(await list()).toEqual([]);
    await api.createEntry(G, { ...late, baseCurrency: "EUR" });
    expect(await list()).toHaveLength(1);
  });

  it("change unless somebody was faster", async () => {
    const id = await add({ title: "Pizza" });
    const update = (title: string, version: number) =>
      api.updateEntry(G, id, { ...input({ title }), version });
    expect((await update("Pasta", 1)).entry).toMatchObject({
      title: "Pasta",
      version: 2,
      updatedBy: { id: ADA },
    });
    expect((await update("Pasta", 1)).entry.version).toBe(2);
    expect(await failure(update("Rice", 1))).toMatchObject({
      status: 409,
      code: "version_conflict",
      current: { title: "Pasta" },
    });
    expect(await fieldsOf(update("x".repeat(81), 2))).toEqual(["title length"]);
    const { entry: stored, history } = await api.getEntry(G, id);
    expect(stored.title).toBe("Pasta");
    expect(history).toMatchObject([
      {
        type: "entry.updated",
        before: { title: "Pizza" },
        changes: [{ field: "title", from: "Pizza", to: "Pasta" }],
      },
      { type: "entry.created", before: null },
    ]);
  });

  it("are deleted and restored", async () => {
    const id = await add();
    expect(await codeOf(api.deleteEntry(G, id, 2))).toBe("version_conflict");
    const deleted = await api.deleteEntry(G, id, 1);
    expect(deleted).toMatchObject({
      entry: { version: 2, deletedAt: "2026-06-15T12:00:00Z" },
      balances: { members: { [ADA]: 0 } },
    });
    expect(await api.deleteEntry(G, id, 1)).toEqual(deleted);
    expect(await list()).toEqual([]);
    expect((await api.getEntry(G, id)).entry.deletedAt).not.toBeNull();
    const update = { ...input({ title: "x" }), version: 2 };
    expect(await failure(api.updateEntry(G, id, update))).toMatchObject({
      status: 409,
      code: "entry_deleted",
      current: { id },
    });
    for (const call of [
      api.confirmEntry(G, id),
      api.setEntryImage(G, id, "x"),
      api.deleteEntryImage(G, id),
    ]) {
      expect(await codeOf(call)).toBe("entry_deleted");
    }
    const restored = await api.restoreEntry(G, id);
    expect(restored).toMatchObject({
      entry: { version: 3, deletedAt: null },
      balances: { members: { [ADA]: 2000 } },
    });
    expect(await api.restoreEntry(G, id)).toEqual(restored);
    expect(await list()).toHaveLength(1);
    expect((await told()).slice(0, 2)).toEqual([
      "entry.restored",
      "entry.deleted",
    ]);
    expect(await codeOf(api.getEntry(G, ulid()))).toBe("not_found");
    expect(await codeOf(api.deleteEntry(G, ulid(), 1))).toBe("not_found");
  });

  it("are listed page by page, newest first", async () => {
    const days = ["2026-06-01", "2026-06-03", "2026-06-02", "2026-06-03"];
    for (const [index, date] of days.entries()) {
      await add({ date, title: `n${index}` });
    }
    const titles = async (query: object) => {
      const { items, next } = await api.listEntries(G, query);
      return { titles: items.map(({ title }) => title), next };
    };
    const first = await titles({ limit: 3 });
    expect(first.titles).toEqual(["n3", "n1", "n2"]);
    expect(first.next).toMatch(/^2026-06-02_/);
    expect(await titles({ before: first.next })).toEqual({
      titles: ["n0"],
      next: null,
    });
    expect((await titles({ limit: 4 })).next).toBeNull();
    const range = { from: "2026-06-02", to: "2026-06-02" };
    expect((await titles(range)).titles).toEqual(["n2"]);
  });

  it("are imported in one go, skipping what is there", async () => {
    const id = await add({ title: "Old" });
    const twice = entry({ title: "New" });
    const result = await api.importEntries(G, [
      entry({ id, title: "x" }),
      twice,
      twice,
    ]);
    expect(result).toMatchObject({
      created: 1,
      skipped: 2,
      balances: { revision: 3, members: { [ADA]: 4000 } },
    });
    const { items } = await api.listGroupActivity(G, {});
    expect(items[0]).toMatchObject({ type: "entries.imported", count: 1 });
    await api.importEntries(G, [twice]);
    expect(await told()).toHaveLength(3);
    expect(await fieldsOf(api.importEntries(G, []))).toEqual([
      "entries length",
    ]);
    const many = Array.from({ length: 51 }, () => entry());
    expect(await fieldsOf(api.importEntries(G, many))).toEqual([
      "entries length",
    ]);
    const wrong = [entry(), entry({ id: "x" })];
    expect(await fieldsOf(api.importEntries(G, wrong))).toEqual([
      "entries.1.id format",
    ]);
    expect(await list()).toHaveLength(2);
  });

  it("that are payments to me can be confirmed", async () => {
    const id = await add(payment(BEN, ADA, 100));
    expect((await api.confirmEntry(G, id)).entry.confirmed).toBe(true);
    expect(await codeOf(api.confirmEntry(G, await add()))).toBe("not_yours");
    const other = await add(payment(ADA, BEN, 100));
    expect(await failure(api.confirmEntry(G, other))).toMatchObject({
      status: 403,
    });
  });
});

describe("pictures", () => {
  it("belong to an entry or a group until they are replaced", async () => {
    const id = await add();
    const [one, two] = [
      await api.uploadImage(G, JPEG),
      await api.uploadImage(G, JPEG),
    ];
    const set = await api.setEntryImage(G, id, one);
    expect(set.entry).toMatchObject({ imageId: one, version: 1 });
    expect(await api.setEntryImage(G, id, one)).toEqual(set);
    await api.setEntryImage(G, id, two);
    expect(await api.getImage(one)).toBeNull();
    expect((await api.getImage(two))?.type).toBe("image/jpeg");
    const { url } = await api.getImageUrl(G, two);
    expect(url).toMatch(/^blob:/);
    expect((await api.getImageUrl(G, two)).url).toBe(url);
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    const without = await api.deleteEntryImage(G, id);
    expect(without.entry.imageId).toBeNull();
    expect(revoke).toHaveBeenCalledWith(url);
    expect(await api.deleteEntryImage(G, id)).toEqual(without);
    expect(await codeOf(api.getImageUrl(G, two))).toBe("not_found");
    expect(
      (await told()).filter((type) => type === "entry.image"),
    ).toHaveLength(3);

    const image = await api.uploadImage(G, JPEG);
    const group = await api.setGroupImage(G, image);
    expect(group).toMatchObject({ imageId: image, version: 2 });
    expect(group.imageUrl).toMatch(/^blob:/);
    expect((await api.getHome()).groups[0]?.imageUrl).toBe(group.imageUrl);
    expect(await api.setGroupImage(G, image)).toEqual(group);
    const plain = await api.deleteGroupImage(G);
    expect(plain).toMatchObject({ imageId: null, imageUrl: null, version: 3 });
    expect(await api.deleteGroupImage(G)).toEqual(plain);
  });

  it("have to be there, small and JPEG", async () => {
    const id = await add();
    expect(await codeOf(api.setEntryImage(G, id, ulid()))).toBe(
      "image_missing",
    );
    const text = await api.uploadImage(G, new Blob(["hello"]));
    expect(await fieldsOf(api.setGroupImage(G, text))).toEqual([
      "imageId format",
    ]);
    const huge = new Blob([new Uint8Array(1_048_577)]);
    expect(await failure(api.uploadImage(G, huge))).toMatchObject({
      status: 413,
      code: "too_large",
    });
    const most = new Blob([new Uint8Array(1_048_576)]);
    expect(await api.uploadImage(G, most)).toHaveLength(26);
  });

  it("free their addresses in the end", async () => {
    const image = await api.uploadImage(G, JPEG);
    const { url } = await api.getImageUrl(G, image);
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    api.close();
    api.close();
    expect(revoke.mock.calls).toEqual([[url]]);
  });
});

describe("reading what is new", () => {
  const cursor = async () => {
    const { revision, lastActivityId } = await read();
    return { known: revision, since: lastActivityId };
  };

  it("tells nothing, the changes, or that there are too many", async () => {
    const gone = await add({ title: "Gone" });
    const seen = await cursor();
    expect(await api.getGroup(G, seen)).toBeNull();
    today = "2026-06-16";
    const id = await add({ title: "New" });
    await api.deleteEntry(G, gone, 1);
    const view = (await api.getGroup(G, seen)) as GroupView;
    expect(view.page).toBeNull();
    expect(view.changes?.entries.map((entry) => entry.id)).toEqual([id]);
    expect(view.changes?.removed).toEqual([gone]);
    expect((await api.getGroup(G, { known: 1 }))?.changes).toBeNull();
    const nowhere = await api.getGroup(G, { known: 1, since: ulid() });
    expect(nowhere?.changes).toBeNull();
    for (let count = 0; count < 100; count++) {
      await api.renameMember(G, BEN, `Ben ${count}`);
    }
    expect((await api.getGroup(G, seen))?.changes).toBeNull();
  });

  it("does not list what an import brought", async () => {
    const seen = await cursor();
    await api.importEntries(G, [entry()]);
    expect((await api.getGroup(G, seen))?.changes).toBeNull();
    const later = await cursor();
    await add();
    expect((await api.getGroup(G, later))?.changes?.entries).toHaveLength(1);
  });

  it("lists activity of one or all groups, page by page", async () => {
    await api.createGroup(groupInput({ id: H, name: "Flat" }));
    await add({ title: "Pizza" });
    const all = await api.listActivity({ limit: 2 });
    expect(all.items.map(({ type, groupId }) => [type, groupId])).toEqual([
      ["entry.created", G],
      ["group.created", H],
    ]);
    expect(all.items[0]).toMatchObject({
      entry: { title: "Pizza", amount: 3000, currency: "EUR", kind: "expense" },
    });
    expect(all.items[0]).not.toHaveProperty("before");
    const rest = await api.listActivity({ before: all.next! });
    expect(rest.items.map(({ groupId }) => groupId)).toEqual([G]);
    expect(rest.next).toBeNull();
    await api.deleteGroup(H, 1);
    expect((await api.listActivity({})).items).toHaveLength(2);
  });
});

describe("recurring expenses", () => {
  const rule = (change: Partial<RuleInput> = {}): RuleInput => ({
    id: R,
    every: "month",
    start: "2026-04-10",
    end: null,
    template: {
      title: "Rent",
      note: "",
      category: "home",
      amount: 900,
      payers: { [ADA]: 900 },
      split: { mode: "equal", members: [ADA, BEN, MIA] },
    },
    ...change,
  });
  const dates = async () => (await list()).map(({ date }) => date);

  it("create what is due at once, and the rest when it is due", async () => {
    const { rule: made, group } = await api.createRule(G, rule());
    expect(made).toMatchObject({
      version: 1,
      next: "2026-07-10",
      status: "active",
      reason: null,
    });
    expect(group).toMatchObject({ ruleCount: 1, entryCount: 3 });
    expect(await dates()).toEqual(["2026-06-10", "2026-05-10", "2026-04-10"]);
    const [latest] = await list();
    expect(latest).toMatchObject({
      id: occurrenceId(R, 2, "2026-06-10"),
      ruleId: R,
      createdBy: { id: ADA, name: "Ada" },
      title: "Rent",
    });
    const actors = async () =>
      (await api.listGroupActivity(G, {})).items.map(({ actor }) => actor?.id);
    // I have just added it, so it did not come by itself.
    expect(await actors()).toEqual(Array(5).fill(ADA));
    expect((await read()).unread).toBe(0);
    today = "2026-07-09";
    await api.getHome();
    expect(await dates()).toHaveLength(3);
    today = "2026-07-10";
    await api.getHome();
    await api.getGroup(G);
    expect(await dates()).toHaveLength(4);
    expect((await list())[0]?.createdBy).toBeNull();
    expect(await actors()).toEqual([undefined, ...Array(5).fill(ADA)]);
    expect((await read()).unread).toBe(1);
    const again = await api.createRule(G, rule());
    expect(again.rule.next).toBe("2026-08-10");
    expect(await api.listRules(G)).toHaveLength(1);
  });

  it("create the first one a day early, for people further east", async () => {
    const { rule: made } = await api.createRule(
      G,
      rule({ start: "2026-06-16" }),
    );
    expect(await dates()).toEqual(["2026-06-16"]);
    expect(made.next).toBe("2026-07-16");
    const later = rule({ id: ulid(), start: "2026-06-17" });
    expect((await api.createRule(G, later)).rule.next).toBe("2026-06-17");
    expect(await dates()).toHaveLength(1);
  });

  it("are mine at first only when they belong to the new rule", async () => {
    await api.createRule(G, rule({ start: "2026-07-10" }));
    today = "2026-07-10";
    await api.createRule(G, rule({ id: ulid(), start: "2026-07-10" }));
    const made = (await list()).map(({ ruleId, createdBy }) => [
      ruleId === R,
      createdBy?.id,
    ]);
    expect(made).toHaveLength(2);
    expect(made).toContainEqual([true, undefined]);
    expect(made).toContainEqual([false, ADA]);
  });

  it("create at most twenty-four at a time, oldest first", async () => {
    await api.createRule(G, rule({ every: "week", start: "2025-12-01" }));
    expect(await dates()).toHaveLength(25);
    await api.getHome();
    expect(await dates()).toHaveLength(29);
  });

  it("start later, and end", async () => {
    const one = await api.createRule(
      G,
      rule({ from: "2026-06-01", end: "2026-06-30" }),
    );
    expect(await dates()).toEqual(["2026-06-10"]);
    expect(one.rule).toMatchObject({ status: "ended", next: null });
    const past = rule({ id: ulid(), end: "2026-04-10", from: "2026-04-11" });
    expect((await api.createRule(G, past)).rule.status).toBe("ended");
    expect(await dates()).toHaveLength(1);
  });

  it("do not create again what was deleted", async () => {
    await api.createRule(G, rule());
    const [latest] = await list();
    await api.deleteEntry(G, latest!.id, 1);
    await api.deleteRule(G, R, 1);
    expect(await api.listRules(G)).toEqual([]);
    await api.createRule(G, rule());
    expect(await dates()).toEqual(["2026-05-10", "2026-04-10"]);
  });

  const update = (change: object, version: number) => {
    const { every, start, end, template } = rule();
    const status = "active" as const;
    return api.updateRule(G, R, {
      every,
      start,
      end,
      template,
      status,
      version,
      ...change,
    });
  };

  it("change without touching what was created", async () => {
    await api.createRule(G, rule());
    const template = {
      ...rule().template,
      title: "Rent 2",
      amount: 1200,
      payers: { [ADA]: 1200 },
    };
    const changed = await update({ template }, 1);
    expect(changed.rule).toMatchObject({
      version: 2,
      next: "2026-07-10",
      template: { title: "Rent 2" },
    });
    expect((await update({ template }, 1)).rule.version).toBe(2);
    expect(await failure(update({}, 1))).toMatchObject({
      code: "version_conflict",
      current: { id: R, version: 2 },
    });
    // Another day does not bring back days that are over.
    const moved = await update({ template, start: "2026-04-12" }, 2);
    expect(moved.rule.next).toBe("2026-07-12");
    expect(await dates()).toEqual(["2026-06-10", "2026-05-10", "2026-04-10"]);
    expect(await codeOf(api.updateRule(G, ulid(), {} as never))).toBe(
      "not_found",
    );
    expect((await list()).map(({ title }) => title)).toContain("Rent");
  });

  it("pause and go on without a backlog", async () => {
    await api.createRule(G, rule());
    const paused = await update({ status: "paused" }, 1);
    expect(paused.rule).toMatchObject({
      status: "paused",
      reason: null,
      next: "2026-07-10",
    });
    today = "2026-09-20";
    await api.getHome();
    expect(await dates()).toHaveLength(3);
    const active = await update({}, 2);
    expect(active.rule).toMatchObject({ status: "active", next: "2026-10-10" });
    expect(await dates()).toHaveLength(3);
  });

  it("go on after their end without a backlog", async () => {
    await api.createRule(G, rule({ end: "2026-04-30" }));
    expect(await dates()).toEqual(["2026-04-10"]);
    const { rule: open } = await update({}, 1);
    expect(open).toMatchObject({ status: "active", next: "2026-07-10" });
    expect(await dates()).toEqual(["2026-04-10"]);
  });

  it("do not book the past when their rhythm changes before the first one", async () => {
    await api.createRule(G, rule({ from: "2026-06-20" }));
    const { rule: weekly } = await update({ every: "week" }, 1);
    expect(weekly.next).toBe("2026-06-26");
    expect(await dates()).toEqual([]);
    // The day it was made for stays, even if it now starts earlier.
    const { rule: earlier } = await update({ start: "2026-04-01" }, 2);
    expect(earlier.next).toBe("2026-07-01");
  });

  it("begin with a first day that moves, forwards and back", async () => {
    await api.createRule(G, rule({ start: "2026-07-14" }));
    const later = await update({ start: "2026-08-02" }, 1);
    expect(later.rule.next).toBe("2026-08-02");
    const earlier = await update({ start: "2026-07-01" }, 2);
    expect(earlier.rule.next).toBe("2026-07-01");
  });

  it("reach back a year at most, whatever the first day becomes", async () => {
    await api.createRule(G, rule({ start: "2026-07-14", every: "year" }));
    const moved = await update({ start: "2020-06-14", every: "year" }, 1);
    // 366 days before today is the 14th of June.
    expect(await dates()).toEqual(["2026-06-14", "2025-06-14"]);
    expect(moved.rule.next).toBe("2027-06-14");
  });

  it("know what they were made for even if that was not saved", async () => {
    const database = memoryDatabase();
    api = createTrialApi(database);
    await api.putProfile(PROFILE);
    await api.createGroup(groupInput());
    await api.createRule(G, rule({ from: "2026-06-20" }));
    await database.transact(["rules"], async (transaction) => {
      const row = await transaction.get<RuleRow>("rules", [G, R]);
      transaction.put("rules", [G, R], without(row!, "from"));
    });
    expect((await update({ every: "week" }, 1)).rule.next).toBe("2026-07-10");
    expect(await dates()).toEqual([]);
  });

  it("keep the names of people who are only named in them", async () => {
    await api.createRule(G, rule({ start: "2026-07-14" }));
    const removed = await api.removeMember(G, MIA);
    expect(removed?.members[2]).toMatchObject({ id: MIA, archived: true });
    // Once more changes nothing.
    expect(await api.removeMember(G, MIA)).toEqual(removed);
    const start = "2026-07-14";
    const paused = await update({ start, status: "paused" }, 1);
    expect(paused.rule.status).toBe("paused");
    await api.deleteRule(G, R, 2);
    const gone = await api.removeMember(G, MIA);
    expect(gone?.members.map(({ id }) => id)).toEqual([ADA, BEN]);
  });

  it("follow me to another spot", async () => {
    const template = {
      ...rule().template,
      split: { mode: "shares" as const, values: { [ADA]: 2, [MIA]: 1 } },
    };
    await api.createRule(G, rule({ start: "2026-07-14", template }));
    // Two spots of one rule cannot become one.
    expect(await codeOf(api.claimMember(G, MIA))).toBe("spot_in_use");
    await api.claimMember(G, BEN);
    expect(await api.listRules(G)).toMatchObject([
      {
        version: 2,
        status: "active",
        template: {
          payers: { [BEN]: 900 },
          split: { mode: "shares", values: { [BEN]: 2, [MIA]: 1 } },
        },
      },
    ]);
  });

  it("forget people who were deleted before that was prevented", async () => {
    const database = memoryDatabase();
    api = createTrialApi(database);
    await api.putProfile(PROFILE);
    await api.createGroup(groupInput());
    const start = "2026-07-14";
    await api.createRule(G, rule({ start }));
    await database.transact(["groups"], async (transaction) => {
      const row = (await transaction.get<GroupRow>("groups", G))!;
      const members = row.group.members.filter(({ id }) => id !== MIA);
      transaction.put("groups", G, {
        ...row,
        group: { ...row.group, members },
      });
    });
    const template = {
      ...rule().template,
      split: { mode: "equal", members: [ADA, BEN] },
    };
    expect((await api.listRules(G))[0]?.template).toEqual(template);
    const paused = await update({ start, template, status: "paused" }, 1);
    expect(paused.rule).toMatchObject({ status: "paused", template });
  });

  it("leave out who is archived, and pause when nobody is left", async () => {
    const template = {
      ...rule().template,
      payers: { [BEN]: 900 },
      split: { mode: "equal" as const, members: [BEN, MIA] },
    };
    await api.createRule(G, rule({ start: "2026-06-10", template }));
    await add({ ...payment(MIA, BEN, 450) });
    await api.removeMember(G, MIA);
    today = "2026-07-10";
    await api.getHome();
    const [latest] = await list();
    expect(latest).toMatchObject({
      date: "2026-07-10",
      shares: { [BEN]: 900 },
    });
    await api.removeMember(G, BEN);
    today = "2026-08-10";
    const [group] = (await api.getHome()).groups;
    expect(await api.listRules(G)).toMatchObject([
      {
        status: "paused",
        reason: "payer_left",
        next: "2026-08-10",
        version: 2,
      },
    ]);
    expect(group?.version).toBe((await read()).version);
    const { items } = await api.listGroupActivity(G, {});
    expect(items[0]).toMatchObject({
      type: "rule.paused",
      actor: null,
      rule: { id: R, title: "Rent", amount: 900, currency: "EUR" },
    });
  });

  it("are checked and limited", async () => {
    expect(await fieldsOf(api.createRule(G, rule({ id: "x" })))).toEqual([
      "id format",
    ]);
    expect(await fieldsOf(api.createRule(G, rule({ start: "x" })))).toEqual([
      "start format",
    ]);
    for (let count = 0; count < 50; count++) {
      await api.createRule(G, rule({ id: ulid(), start: "2026-08-01" }));
    }
    expect(await limitOf(api.createRule(G, rule()))).toBe("rules");
  });

  it("are deleted with their version", async () => {
    const { group } = await api.createRule(G, rule());
    expect(await codeOf(api.deleteRule(G, R, 2))).toBe("version_conflict");
    const after = await api.deleteRule(G, R, 1);
    expect(after).toMatchObject({
      ruleCount: 0,
      entryCount: 3,
      version: group.version + 1,
    });
    expect(await codeOf(api.deleteRule(G, R, 1))).toBe("not_found");
    expect((await told())[0]).toBe("rule.deleted");
  });
});

describe("the end", () => {
  it("removes everything", async () => {
    await add();
    await api.deleteAccount();
    expect(await api.getHome()).toEqual({
      profile: null,
      groups: [],
      deletedGroups: [],
    });
    expect((await api.listActivity({})).items).toEqual([]);
  });

  it("only clears what has not changed since", async () => {
    const { revision } = await read();
    await add();
    expect(await api.clear({ [G]: revision })).toBe(false);
    expect(await api.clear({})).toBe(false);
    expect(await list()).toHaveLength(1);
    expect(await api.clear({ [G]: revision + 1 })).toBe(true);
    expect((await api.getHome()).groups).toEqual([]);
  });
});
