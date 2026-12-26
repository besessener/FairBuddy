import type { Entry, Group, Member } from "../client";
import { type Draft, newDraft } from "./draft";

export const TODAY = "2026-06-15";
export const [ADA, BEN, MIA] = ["ada", "ben", "mia"] as const;

export function member(id: string, change: Partial<Member> = {}): Member {
  return {
    ...{ id, name: id, emoji: null, imageId: null, color: "sky" },
    ...{ balance: 0, archived: false, hasAccount: false, hasLogin: false },
    ...change,
  } as Member;
}

export function group(change: Partial<Group> = {}): Group {
  return {
    ...{ id: "g", name: "Lisbon", currency: "EUR", me: ADA },
    members: [member(ADA), member(BEN), member(MIA)],
    defaultSplit: { mode: "equal" },
    ...change,
  } as Group;
}

/** Ben has left. */
export const left = () =>
  group({
    members: [member(ADA), member(BEN, { archived: true }), member(MIA)],
  });

export function entry(change: Partial<Entry> = {}): Entry {
  const amount = change.amount ?? 3000;
  return {
    ...{ id: "e1", kind: "expense", title: "Dinner", category: "food" },
    ...{ note: "", date: "2026-06-10", currency: "EUR", rate: null },
    ...{ baseAmount: amount, payers: { [ADA]: amount }, method: null },
    split: { mode: "equal", members: [ADA, BEN, MIA] },
    ...{ version: 1, ruleId: null, imageId: null },
    ...change,
    amount,
  } as Entry;
}

export function draft(change: Partial<Draft> = {}, of = group()): Draft {
  return { ...newDraft(of, TODAY), id: "d", ...change };
}
