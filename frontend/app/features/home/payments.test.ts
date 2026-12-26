import { expect, it } from "vitest";

import type { Entry, Group, Member } from "../../lib/client";
import { nextPayments, pendingPayments } from "./payments";

const group = (id: string, balances: Record<string, number>) =>
  ({
    id,
    me: "me",
    members: Object.entries(balances).map(
      ([member, balance]) => ({ id: member, balance }) as Member,
    ),
  }) as Group;

it("asks about payments to me that wait for an answer, oldest first", () => {
  const payment = (id: string, more: Partial<Entry> = {}) =>
    ({
      id,
      kind: "payment",
      confirmed: false,
      payers: { b: 5 },
      shares: { me: 5 },
      ...more,
    }) as Entry;
  const entries = [
    payment("new"),
    payment("old"),
    payment("done", { confirmed: true }),
    payment("mine", { shares: { b: 5 }, payers: { me: 5 } }),
    payment("expense", { kind: "expense" }),
    payment("nobody", { payers: { x: 5 } }),
  ];
  const all = group("g", { me: 0, b: 0 });
  expect(
    pendingPayments(all, entries).map(({ entry, payer }) => [
      entry.id,
      payer.id,
    ]),
  ).toEqual([
    ["old", "b"],
    ["new", "b"],
  ]);
});

it("lists what I pay before what I get", () => {
  const groups = [
    group("g1", { me: 700, b: -700 }),
    group("g2", { me: -300, c: 300 }),
    group("g3", { me: 0, b: -5, c: 5 }),
    group("g4", { me: -20, b: 20 }),
  ];
  expect(
    nextPayments(groups).map(({ group: { id }, person, iPay, amount }) => [
      id,
      person.id,
      iPay,
      amount,
    ]),
  ).toEqual([
    ["g2", "c", true, 300],
    ["g4", "b", true, 20],
    ["g1", "b", false, 700],
  ]);
});
