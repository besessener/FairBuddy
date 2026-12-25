import { expect, it } from "vitest";

import type { NewEntry } from "../client";
import {
  activity,
  entryChanges,
  groupChanges,
  withoutBefore,
} from "./activities";
import { ADA, BEN, entry, FakeServer, G, input, payment } from "./fixtures.mjs";

it("names values that can be read, and only the field for the others", () => {
  const before = input({ title: "Pizza" });
  const after = input({
    title: "Pasta",
    note: "x",
    amount: 100,
    date: "2026-06-11",
    category: "other",
    kind: "refund",
    split: { mode: "equal", members: [ADA] },
  });
  expect(entryChanges(before, after)).toEqual([
    { field: "title", from: "Pizza", to: "Pasta" },
    { field: "amount", from: 3000, to: 100 },
    { field: "date", from: "2026-06-10", to: "2026-06-11" },
    { field: "category", from: "food", to: "other" },
    { field: "kind", from: "expense", to: "refund" },
    { field: "note", from: null, to: null },
    { field: "split", from: null, to: null },
  ]);
  expect(entryChanges(before, { ...before })).toEqual([]);
});

it("does not care about the order of keys or the part of a single payer, but about lists", () => {
  const paid = (payers: Record<string, number>) => input({ payers });
  const [one, two] = [
    { [ADA]: 1, [BEN]: 2 },
    { [BEN]: 2, [ADA]: 1 },
  ];
  expect(entryChanges(paid(one), paid(two))).toEqual([]);
  const payers = [{ field: "payers", from: null, to: null }];
  expect(entryChanges(paid(one), paid({ [ADA]: 2, [BEN]: 1 }))).toEqual(payers);
  expect(entryChanges(paid({ [ADA]: 1 }), paid({ [BEN]: 1 }))).toEqual(payers);
  expect(entryChanges(paid({ [ADA]: 1 }), paid({ [ADA]: 2 }))).toEqual([]);
  const split = (members: string[]) =>
    input({ split: { mode: "equal", members } });
  expect(entryChanges(split([ADA, BEN]), split([BEN, ADA]))).toHaveLength(1);
});

it("tells about a group, and what it is about", async () => {
  const group = await new FakeServer().fill();
  const next = { ...group, currency: "USD", emoji: "🐙" };
  expect(groupChanges(group, next)).toEqual([
    { field: "emoji", from: "🏖️", to: "🐙" },
    { field: "currency", from: "EUR", to: "USD" },
  ]);
  const told = activity("id", "at", group, "group.updated", null);
  expect(told).toEqual({
    id: "id",
    at: "at",
    groupId: group.id,
    type: "group.updated",
    actor: null,
    entry: null,
    member: null,
    rule: null,
    changes: [],
    count: null,
    before: null,
  });
  expect(withoutBefore(told)).not.toHaveProperty("before");
});

it("names both sides of a payment, as they are called now", async () => {
  const server = new FakeServer();
  await server.fill();
  const about = async (change: Partial<NewEntry>) => {
    const made = entry(change);
    const { entry: held } = await server.api.createEntry(G, made);
    const { group } = (await server.api.getGroup(G))!;
    return activity("id", "at", group, "entry.deleted", null, { entry: held })
      .entry;
  };
  await server.api.renameMember(G, BEN, "Benjamin");
  expect(await about(payment(BEN, ADA, 500))).toMatchObject({
    payer: { id: BEN, name: "Benjamin" },
    payee: { id: ADA, name: "Ada" },
  });
  expect(await about({})).toMatchObject({ payer: null, payee: null });
});
