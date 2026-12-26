import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ApiClient, GroupView } from "../client";
import { setClock, todayUtc } from "../clock";
import { memoryDatabase } from "../data/database";
import { createTrialApi } from "../data/trial";
import { validateEntry } from "../domain/entry";
import { isUlid } from "../domain/ids";
import { ibanError } from "../payments/bank";
import {
  DEMO_ENTRY,
  DEMO_FLAT,
  DEMO_GROUP,
  DEMO_PROFILE,
  demoClock,
  demoGroups,
  demoOptions,
  fillDemo,
} from ".";

let api: ApiClient;
const view = async (id: string) =>
  (await api.getGroup(id, { entries: 200 })) as GroupView;

beforeEach(async () => {
  setClock(demoClock);
  const database = memoryDatabase();
  await fillDemo(database);
  api = createTrialApi(database, demoOptions);
});
afterEach(() => {
  setClock(null);
  vi.unstubAllGlobals();
});

it("opens with me and two groups", async () => {
  expect(todayUtc()).toBe("2026-06-15");
  const { profile, groups, deletedGroups } = await api.getHome();
  expect(profile).toEqual(DEMO_PROFILE);
  expect(groups.map(({ name }) => name).sort()).toEqual([
    "Flat 12",
    "Weekend in Lisbon",
  ]);
  expect(deletedGroups).toEqual([]);
});

it("has a trip in which I owe something", async () => {
  const { group, page, transfers } = await view(DEMO_GROUP);
  const [ada, ...others] = group.members;
  expect(ada).toMatchObject({ id: group.me, name: "Ada", owner: true });
  expect(ada!.balance).toBeLessThan(0);
  expect(transfers.some(({ from }) => from === group.me)).toBe(true);
  expect(
    others.map(({ name, account, personId }) => [name, account, !!personId]),
  ).toEqual([
    ["Ben", true, true],
    ["Mia", true, true],
    ["Jonas", false, false],
  ]);
  const entries = page!.items;
  expect(entries).toHaveLength(14);
  expect(group.entryCount).toBe(14);
  const count = (find: (entry: (typeof entries)[number]) => boolean) =>
    entries.filter(find).length;
  expect(count(({ currency }) => currency === "USD")).toBe(1);
  expect(count(({ kind }) => kind === "refund")).toBe(1);
  expect(count(({ confirmed }) => confirmed === true)).toBe(1);
  expect(count(({ confirmed }) => confirmed === false)).toBe(1);
  const dinner = entries.find(({ id }) => id === DEMO_ENTRY);
  expect(dinner?.split.mode).toBe("items");
});

it("has a flat with nothing to settle and a paused rent", async () => {
  const { group, transfers } = await view(DEMO_FLAT);
  expect(group.members).toHaveLength(3);
  expect(group.members.every(({ balance }) => balance === 0)).toBe(true);
  expect(transfers).toEqual([]);
  expect(await api.listRules(DEMO_FLAT)).toMatchObject([
    { every: "month", status: "paused", template: { title: "Rent" } },
  ]);
  expect(group.ruleCount).toBe(1);
});

it("only holds what the server would accept", () => {
  for (const { group, entries, rules } of demoGroups()) {
    expect(group.members.reduce((sum, { balance }) => sum + balance, 0)).toBe(
      0,
    );
    const ids = [
      group.id,
      ...group.members.map(({ id }) => id),
      ...entries.map(({ id }) => id),
      ...rules.map(({ id }) => id),
    ];
    expect(ids.filter((id) => !isUlid(id))).toEqual([]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of entries) {
      expect(
        validateEntry(entry, group, null, "2026-06-15"),
        entry.title,
      ).toEqual([]);
      expect(entry.createdAt <= "2026-06-15T18:00:00Z").toBe(true);
    }
  }
});

it("tells how it came about, newest first", async () => {
  const { items } = await api.listGroupActivity(DEMO_GROUP, { limit: 100 });
  expect(items).toHaveLength(15);
  expect(items.at(-1)).toMatchObject({
    type: "group.created",
    actor: { name: "Ada" },
  });
  const times = items.map(({ at }) => at);
  expect(times).toEqual([...times].sort().reverse());
  const { group } = await view(DEMO_GROUP);
  expect(group).toMatchObject({
    lastActivityId: items[0]?.id,
    lastActivityAt: items[0]?.at,
    activityCount: items.length,
  });
});

it("knows how to pay Mia, without a real person or a PayPal name", async () => {
  const { group } = await view(DEMO_GROUP);
  const mia = group.members.find(({ name }) => name === "Mia")!;
  const details = await api.getMemberPaymentDetails(DEMO_GROUP, mia.id);
  expect(details).toMatchObject({
    paypal: null,
    other: null,
    bank: { iban: "DE89370400440532013000" },
  });
  expect(ibanError(details.bank!.iban)).toBeNull();
});

it("can be used like a trial", async () => {
  const { group, page } = await view(DEMO_GROUP);
  const unconfirmed = page!.items.find(({ confirmed }) => confirmed === false)!;
  const { entry } = await api.confirmEntry(DEMO_GROUP, unconfirmed.id);
  expect(entry.confirmed).toBe(true);
  const ben = group.members[1]!;
  expect(ben.used).toBe(true);
});

it("has a payment that waits for me to confirm it", async () => {
  const { group, page } = await view(DEMO_GROUP);
  const waiting = page!.items.filter(
    ({ kind, confirmed, split }) =>
      kind === "payment" &&
      confirmed === false &&
      split.mode === "exact" &&
      group.me in split.values,
  );
  expect(waiting).toHaveLength(1);
  expect(group.toConfirm).toBe(1);
  expect((await view(DEMO_FLAT)).group.toConfirm).toBe(0);

  const { id, version } = waiting[0]!;
  await api.deleteEntry(DEMO_GROUP, id, version);
  expect((await view(DEMO_GROUP)).group.toConfirm).toBe(0);
  const last = async () =>
    (await api.listGroupActivity(DEMO_GROUP, {})).items[0]!;
  expect(await last()).toMatchObject({
    type: "entry.deleted",
    changes: [{ field: "confirmed", from: false, to: null }],
    entry: { payee: { id: group.me }, payer: { name: expect.any(String) } },
  });
  // Deleting any other entry says nothing of the kind.
  await api.deleteEntry(DEMO_GROUP, DEMO_ENTRY, 1);
  expect((await last()).changes).toEqual([]);
});

it("speaks German, with the same money and the same ids", () => {
  const words = () => {
    const found = new Set<string>();
    const plain = JSON.stringify(demoGroups(), (key, value: unknown) => {
      if (typeof value !== "string" || !/^(title|name|note)$/.test(key))
        return value;
      if (value) found.add(value);
      return "";
    });
    return { found, plain };
  };
  const english = words();
  vi.stubGlobal("navigator", { languages: ["de-DE"] });
  const german = words();
  expect(german.plain).toBe(english.plain);
  const same = [...english.found].filter((text) => german.found.has(text));
  // Names, and words that are German too.
  expect(same.sort()).toMatchInlineSnapshot(`
    [
      "Ada",
      "Ben",
      "Jonas",
      "Mia",
      "Pastéis de nata",
      "Souvenirs",
    ]
  `);
});
