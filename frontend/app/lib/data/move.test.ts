import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { Entry, GroupView, NewEntry, RuleInput } from "../client";
import { setClock } from "../clock";
import { fillDemo } from "../demo";
import { ulid } from "../ulid";
import { memoryDatabase } from "./database";
import {
  ADA,
  BEN,
  entry,
  FakeServer,
  G,
  groupInput,
  input,
  JPEG,
  MIA,
  payment,
  PROFILE,
} from "./fixtures.mjs";
import { exportGroups, moveTrial } from "./move";
import { ApiError } from "./retry";
import { createTrialApi, type TrialClient } from "./trial";

const RENT = "01JGRENT000000000000000001";
const CLEANER = "01JGRENT000000000000000002";
// Goes on from test to test, because new ids never go back.
let time = Date.parse("2026-06-15T12:00:00Z");
let trial: TrialClient;
let server: FakeServer;

/** Every call is a while after the one before, so that what is later can be told. */
const later = (seconds = 10) => (time += seconds * 1000);

beforeEach(async () => {
  setClock(() => time);
  trial = createTrialApi(memoryDatabase());
  await trial.putProfile(PROFILE);
  await trial.createGroup(groupInput());
  server = new FakeServer();
  later();
});
afterEach(() => {
  setClock(null);
  vi.restoreAllMocks();
});

const rule = (id: string, change: Partial<RuleInput> = {}): RuleInput => ({
  id,
  every: "month",
  start: "2026-07-01",
  end: null,
  template: {
    title: id === RENT ? "Rent" : "Cleaner",
    note: "",
    category: "home",
    amount: 900,
    payers: { [ADA]: 900 },
    split: { mode: "equal", members: [ADA, BEN] },
  },
  ...change,
});
const update = async (client: TrialClient, id: string, change: object) => {
  const held = (await client.listRules(G)).find((each) => each.id === id)!;
  const { version, every, start, end, status, template } = held;
  await client.updateRule(G, id, {
    ...{ version, every, start, end, template },
    status: status === "paused" ? "paused" : "active",
    ...change,
  });
};
const edit = async (client: TrialClient, id: string, change: object) => {
  const { version } = (await client.getEntry(G, id)).entry;
  await client.updateEntry(G, id, { ...input(change), version });
};
const add = async (change: Partial<NewEntry> = {}, client = trial) => {
  const made = entry(change);
  await client.createEntry(G, made);
  return made.id;
};
const read = async (client: TrialClient = server.api) =>
  ((await client.getGroup(G, { entries: 200 })) as GroupView).group;
const entries = async () =>
  (await server.api.listEntries(G, { limit: 200 })).items;
const names = async () =>
  (await read()).members
    .filter(({ archived }) => !archived)
    .map(({ name }) => name);
const move = async () => {
  later();
  await moveTrial(trial, server.client(), () => undefined);
  later();
};
/** Everything has arrived, but the trial does not learn that. */
const moveHalf = async () => {
  later();
  const clear = vi
    .spyOn(trial, "clear")
    .mockRejectedValueOnce(new ApiError(0, "network"));
  await expect(move()).rejects.toMatchObject({ code: "network" });
  clear.mockRestore();
  later();
};
const balances = async () => (await read()).members.map((each) => each.balance);

it("moves everything there is, and then deletes it here", async () => {
  const pizza = await add({ title: "Pizza" });
  await trial.setEntryImage(G, pizza, await trial.uploadImage(G, JPEG));
  await add({ title: "Old", split: { mode: "equal", members: [ADA, MIA] } });
  await add(payment(MIA, ADA, 2500));
  await trial.setGroupImage(G, await trial.uploadImage(G, JPEG));
  await trial.updateGroupLink(G, { pinned: true });
  await trial.removeMember(G, MIA);
  await trial.updateGroup(G, {
    version: (await read(trial)).version,
    defaultSplit: { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } },
  });
  await trial.createRule(G, rule(RENT));
  await trial.createRule(G, rule(CLEANER));
  await update(trial, CLEANER, { status: "paused" });
  const before = await read(trial);
  await move();
  expect(await server.titles()).toEqual(["", "Old", "Pizza"]);
  const after = await read();
  expect(after).toMatchObject({ pinned: true, entryCount: 3, ruleCount: 2 });
  expect(after.defaultSplit).toEqual(before.defaultSplit);
  expect(after.imageId).not.toBeNull();
  expect(await names()).toEqual(["Ada", "Ben"]);
  expect(after.members.map(({ balance }) => balance)).toEqual(
    before.members.map(({ balance }) => balance),
  );
  expect((await server.api.getEntry(G, pizza)).entry.imageId).not.toBeNull();
  expect(await server.api.listRules(G)).toMatchObject([
    { id: RENT, status: "active", next: "2026-07-01" },
    { id: CLEANER, status: "paused" },
  ]);
  expect((await trial.getHome()).groups).toEqual([]);
});

it("moves my photo unless the account has one", async () => {
  await trial.setProfileImage(await trial.uploadProfileImage(JPEG));
  await moveHalf();
  const { profile } = await server.api.getHome();
  expect(profile).toMatchObject({ name: "Ada", imageId: expect.any(String) });
  expect(await server.api.getImage(profile!.imageId!)).toEqual(JPEG);
  expect((await read()).members[0]?.imageId).toBe(profile?.imageId);
  await move();
  expect((await server.api.getHome()).profile).toEqual(profile);
});

it("leaves an account as it looks that was there before", async () => {
  await server.api.putProfile({ ...PROFILE, name: "Adele" });
  await trial.setProfileImage(await trial.uploadProfileImage(JPEG));
  await move();
  const { profile } = await server.api.getHome();
  expect(profile).toMatchObject({ name: "Adele", imageId: null });
  expect((await read()).members[0]?.imageId).toBeNull();
});

it("goes on with the photo, unless the account has got one or lost it since", async () => {
  await trial.setProfileImage(await trial.uploadProfileImage(JPEG));
  server.faults = [null, "down"];
  await expect(move()).rejects.toMatchObject({ code: "network" });
  const imageId = async () =>
    (await server.api.getHome()).profile?.imageId ?? null;
  expect(await imageId()).toBeNull();
  await moveHalf();
  expect(await imageId()).not.toBeNull();
  await server.api.deleteProfileImage();
  await move();
  expect(await imageId()).toBeNull();
});

it("does not replace a photo that the account has got in the meantime", async () => {
  await trial.setProfileImage(await trial.uploadProfileImage(JPEG));
  server.faults = [null, "down"];
  await expect(move()).rejects.toMatchObject({ code: "network" });
  const theirs = await server.api.uploadProfileImage(JPEG);
  await server.api.setProfileImage(theirs);
  await move();
  expect((await server.api.getHome()).profile?.imageId).toBe(theirs);
});

it("moves settings and rules too that no activity tells about", async () => {
  const database = memoryDatabase();
  await fillDemo(database);
  trial = createTrialApi(database);
  const before = (await trial.getHome()).groups;
  expect(before.some(({ ruleCount }) => ruleCount > 0)).toBe(true);
  await move();
  const after = (await server.api.getHome()).groups;
  for (const group of before) {
    const moved = after.find(({ id }) => id === group.id);
    expect(moved?.defaultSplit).toEqual(group.defaultSplit);
    expect(moved?.ruleCount).toBe(group.ruleCount);
    expect(moved?.members.map(({ archived }) => archived)).toEqual(
      group.members.map(({ archived }) => archived),
    );
  }
});

it("does nothing more the second time", async () => {
  const pizza = await add({ title: "Pizza" });
  await trial.setEntryImage(G, pizza, await trial.uploadImage(G, JPEG));
  await trial.setGroupImage(G, await trial.uploadImage(G, JPEG));
  await trial.renameMember(G, BEN, "Benjamin");
  await trial.createRule(G, rule(RENT));
  await update(trial, RENT, { status: "paused" });
  await moveHalf();
  const { revision } = await read();
  await move();
  expect((await read()).revision).toBe(revision);
});

it("brings along what was changed here after an unfinished move", async () => {
  await add({ title: "Pizza" });
  await trial.addMember(G, { id: ulid(), name: "Joe" });
  await trial.createRule(G, rule(RENT));
  await trial.createRule(G, rule(CLEANER));
  await moveHalf();
  const { version } = await read(trial);
  await trial.updateGroup(G, {
    version,
    name: "Our flat",
    emoji: "🏠",
    defaultSplit: { mode: "shares", values: { [ADA]: 3, [BEN]: 1 } },
  });
  await trial.renameMember(G, BEN, "Benjamin");
  await trial.removeMember(G, (await read(trial)).members[3]!.id);
  await trial.deleteRule(G, CLEANER, 1);
  await update(trial, RENT, { every: "week" });
  await move();
  expect(await read()).toMatchObject({
    name: "Our flat",
    emoji: "🏠",
    color: "coral",
    defaultSplit: { mode: "shares", values: { [ADA]: 3, [BEN]: 1 } },
  });
  expect(await names()).toEqual(["Ada", "Benjamin", "Mia"]);
  expect(await server.api.listRules(G)).toMatchObject([
    { id: RENT, every: "week" },
  ]);
});

it("goes on where nothing but the group itself had arrived", async () => {
  vi.spyOn(Math, "random").mockReturnValue(0); // no waiting between the tries
  const importEntries = vi
    .spyOn(server.api, "importEntries")
    .mockRejectedValue(new ApiError(0, "network"));
  await add({ title: "Pizza" });
  await expect(move()).rejects.toMatchObject({ code: "network" });
  importEntries.mockRestore();
  const { version } = await read(trial);
  await trial.updateGroup(G, { version, name: "Our flat" });
  await move();
  expect(await read()).toMatchObject({ name: "Our flat", entryCount: 1 });
});

it("deletes a rule here and there whatever the clocks say", async () => {
  await trial.createRule(G, rule(RENT));
  await moveHalf();
  time -= 3_600_000;
  await trial.deleteRule(G, RENT, 1);
  time += 3_600_000;
  await move();
  expect(await server.api.listRules(G)).toEqual([]);
});

it("lets people leave who came and went between two attempts", async () => {
  await moveHalf();
  const joe = ulid();
  await trial.addMember(G, { id: joe, name: "Joe" });
  await add({
    payers: { [joe]: 900 },
    amount: 900,
    split: { mode: "equal", members: [joe] },
  });
  await trial.renameMember(G, joe, "Joseph");
  await trial.removeMember(G, joe);
  await trial.renameMember(G, BEN, "Benjamin");
  await trial.removeMember(G, BEN);
  // The second attempt breaks off after the new name of Ben.
  const remove = vi
    .spyOn(server.api, "removeMember")
    .mockRejectedValueOnce(new ApiError(0, "network"));
  await expect(move()).rejects.toMatchObject({ code: "network" });
  remove.mockRestore();
  await move();
  expect(await names()).toEqual(["Ada", "Mia"]);
  const left = (await read()).members.find(({ id }) => id === joe);
  expect(left).toMatchObject({ name: "Joseph", archived: true });
});

it("keeps somebody who was only added in the account", async () => {
  await moveHalf();
  await server.api.addMember(G, { id: ulid(), name: "Kim" });
  await move();
  expect(await names()).toEqual(["Ada", "Ben", "Mia", "Kim"]);
});

it("keeps a rule that was added in the account", async () => {
  await moveHalf();
  await server.api.createRule(G, rule(RENT));
  await move();
  expect(await server.api.listRules(G)).toHaveLength(1);
});

it("keeps what was changed in the account since then", async () => {
  const pizza = await add({ title: "Pizza" });
  const taxi = await add({ title: "Taxi" });
  await trial.createRule(G, rule(RENT));
  await trial.createRule(G, rule(CLEANER));
  await moveHalf();
  // First here ...
  await trial.updateGroup(G, { version: 3, name: "Here", color: "mint" });
  await trial.renameMember(G, BEN, "Here");
  await edit(trial, pizza, { title: "Here" });
  await trial.deleteEntry(G, taxi, 1);
  await update(trial, RENT, { every: "week" });
  await trial.deleteRule(G, CLEANER, 1);
  later();
  // ... then there.
  const there = server.api;
  await there.updateGroup(G, {
    version: (await read()).version,
    name: "There",
  });
  await there.renameMember(G, BEN, "There");
  await edit(there, pizza, { title: "There" });
  await edit(there, taxi, { title: "Taxi home" });
  await update(there, RENT, { every: "year" });
  await update(there, CLEANER, { every: "year" });
  await add({ title: "New", payers: { [MIA]: 3000 } }, there);
  await move();
  expect(await read()).toMatchObject({ name: "There", color: "mint" });
  expect(await names()).toEqual(["Ada", "There", "Mia"]);
  expect(await server.titles()).toEqual(["New", "Taxi home", "There"]);
  expect(await there.listRules(G)).toMatchObject([
    { id: RENT, every: "year" },
    { id: CLEANER, every: "year" },
  ]);
});

it("does not bring back what was deleted in the account", async () => {
  const pizza = await add({ title: "Pizza" });
  await trial.createRule(G, rule(RENT));
  await moveHalf();
  await server.api.deleteEntry(G, pizza, 1);
  await server.api.deleteRule(G, RENT, 1);
  await move();
  expect(await entries()).toEqual([]);
  expect(await server.api.listRules(G)).toEqual([]);
});

it("takes the last of several changes of one entry", async () => {
  const id = await add({ title: "Hotel", amount: 9000 });
  await moveHalf();
  await edit(trial, id, { title: "Hotel", amount: 8100 });
  await moveHalf();
  expect(await balances()).toEqual([5400, -2700, -2700]);
  await edit(trial, id, { title: "Hotel", amount: 5000 });
  await server.api.deleteEntry(G, id, 2);
  later();
  await edit(trial, id, { title: "Hotel", amount: 6000 });
  await move();
  expect(await balances()).toEqual([4000, -2000, -2000]);
});

it("follows photos that were changed or taken off", async () => {
  const [one, two] = [await add({ title: "One" }), await add({ title: "Two" })];
  const photo = () => trial.uploadImage(G, JPEG);
  await trial.setEntryImage(G, one, await photo());
  await trial.setEntryImage(G, two, await photo());
  await trial.setGroupImage(G, await photo());
  await moveHalf();
  const imageOf = async (id: string) =>
    (await server.api.getEntry(G, id)).entry.imageId;
  const before = [await imageOf(one), await imageOf(two)];
  expect(before).not.toContain(null);
  await trial.deleteEntryImage(G, one);
  await trial.setEntryImage(G, two, await photo());
  await trial.deleteGroupImage(G);
  await move();
  expect(await imageOf(one)).toBeNull();
  expect(await imageOf(two)).not.toBeNull();
  expect(await imageOf(two)).not.toBe(before[1]);
  expect((await read()).imageId).toBeNull();
});

it("goes on with a group that was deleted in the account to start again", async () => {
  await add({ title: "Pizza" });
  await moveHalf();
  await server.api.deleteGroup(G, (await read()).version);
  await add({ title: "Bus" });
  await move();
  expect(await server.titles()).toEqual(["Bus", "Pizza"]);
  expect((await server.api.getHome()).deletedGroups).toEqual([]);
});

it("changes the currency of a group that has become empty", async () => {
  const id = await add();
  await moveHalf();
  await trial.deleteEntry(G, id, 1);
  const { version } = await read(trial);
  await trial.updateGroup(G, { version, currency: "CHF" });
  const francs = { currency: "CHF", baseCurrency: "CHF", title: "Rösti" };
  await add(francs);
  await move();
  expect((await read()).currency).toBe("CHF");
  expect(await server.titles()).toEqual(["Rösti"]);
});

it("knows me under the spot that turned out to be mine", async () => {
  await moveHalf();
  await trial.claimMember(G, BEN);
  await add({
    payers: { [BEN]: 3000 },
    split: { mode: "equal", members: [BEN, MIA] },
  });
  await move();
  expect((await read()).me).toBe(BEN);
  expect(await names()).toEqual(["Ben", "Mia"]);
});

it("leaves a person there who is needed by an entry of the account", async () => {
  await moveHalf();
  await add({ title: "New", payers: { [MIA]: 3000 } }, server.api);
  later();
  await trial.removeMember(G, MIA);
  await move();
  expect(await names()).toEqual(["Ada", "Ben", "Mia"]);
});

it("moves the other groups when one has too many people, and keeps the trial", async () => {
  const crowd = groupInput({
    id: ulid(),
    name: "Club",
    members: Array.from({ length: 49 }, () => ({ id: ulid(), name: "Tom" })),
  });
  const club = await trial.createGroup(crowd);
  const first = club.members[1]!.id;
  // Somebody who has left still needs a spot.
  await trial.createEntry(crowd.id, {
    ...entry({ payers: { [ADA]: 3000 } }),
    split: { mode: "equal", members: [first] },
  });
  await trial.createEntry(crowd.id, entry(payment(first, ADA, 3000)));
  await trial.removeMember(crowd.id, first);
  await trial.addMember(crowd.id, { id: ulid(), name: "Kim" });
  await add({ title: "Pizza" });
  await expect(move()).rejects.toMatchObject({
    code: "limit_reached",
    fields: [{ code: "members" }],
  });
  expect(await server.titles()).toEqual(["Pizza"]);
  expect((await trial.getHome()).groups).toHaveLength(2);
});

it("exports entries in the order the app shows them", async () => {
  const [first, second] = [entry({ title: "1" }), entry({ title: "2" })];
  await trial.createEntry(G, second);
  later();
  await trial.createEntry(G, first);
  const [group] = (await exportGroups(trial)).groups;
  expect(
    group?.entries.map(({ title }: Pick<Entry, "title">) => title),
  ).toEqual(["1", "2"]);
});

it("says so when the first half is in another account, and keeps the trial", async () => {
  const refuse = (code: "id_taken" | "not_found") => () =>
    Promise.reject(new ApiError(code === "id_taken" ? 409 : 404, code));
  vi.spyOn(server.api, "createGroup").mockImplementation(refuse("id_taken"));
  vi.spyOn(server.api, "restoreGroup").mockImplementation(refuse("not_found"));
  await expect(
    moveTrial(trial, server.api, () => undefined),
  ).rejects.toMatchObject({ code: "id_taken" });
  expect((await trial.getHome()).groups).toHaveLength(1);
});
