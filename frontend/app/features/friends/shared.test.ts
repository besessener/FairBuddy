import { describe, expect, it } from "vitest";

import type { Group, Member } from "../../lib/client";
import { isUlid } from "../../lib/domain/ids";
import { people } from "../../lib/people";
import {
  findPeople,
  groupsWithout,
  memberFrom,
  personOf,
  sharedGroups,
  totalsWith,
} from "./shared";

const spot = (
  id: string,
  name: string,
  balance: number,
  change: Partial<Member> = {},
) =>
  ({
    id,
    name,
    balance,
    emoji: null,
    color: "sky",
    account: false,
    archived: false,
    personId: null,
    ...change,
  }) as Member;
const ben = { account: true, personId: "abc" };
const group = (id: string, currency: string, members: Member[], change = {}) =>
  ({
    id,
    currency,
    me: "me",
    members,
    pinned: false,
    archived: false,
    lastActivityAt: "2026-06-01T00:00:00Z",
    ...change,
  }) as Group;

const trip = group("trip", "EUR", [
  spot("me", "Ada", -500),
  spot("t1", "Zoe", 800),
  spot("t2", "Ben", -300, ben),
]);
const flat = group(
  "flat",
  "CZK",
  [spot("me", "Ada", 700), spot("f1", "Benny", -700, ben)],
  { pinned: true },
);
const old = group(
  "old",
  "EUR",
  [spot("me", "Ada", 0), spot("o1", "zoe", 0), spot("o2", "Zoe", 0)],
  { archived: true },
);
const work = group("work", "EUR", [spot("me", "Ada", 0)]);
const groups = [old, trip, flat, work];
const find = (key: string) => personOf(groups, key)!;

it("finds people by a part of the name", () => {
  const all = people(groups, []);
  expect(findPeople(all, " zO ").map(({ name }) => name)).toEqual(["zoe"]);
  expect(findPeople(all, "")).toHaveLength(2);
  expect(findPeople(all, "x")).toEqual([]);
});

it("knows a person by the key, and nobody else", () => {
  expect(find("abc").spots).toHaveLength(2);
  expect(personOf(groups, "gone")).toBeNull();
});

it("tells both directions apart, one line per currency", () => {
  expect(totalsWith(find("abc"))).toEqual([
    { currency: "CZK", back: 700, owe: 0 },
  ]);
  expect(totalsWith(find("name:zoe"))).toEqual([
    { currency: "EUR", back: 0, owe: 500 },
  ]);
});

describe("sharedGroups", () => {
  it("lists pinned groups first and archived ones last, with what is open between us", () => {
    expect(
      sharedGroups(groups, find("abc")).map(({ group: { id }, ...rest }) => ({
        id,
        ...rest,
      })),
    ).toEqual([
      { id: "flat", memberId: "f1", amount: 700 },
      { id: "trip", memberId: "t2", amount: 0 },
    ]);
  });

  it("has a row for each place with the same name", () => {
    expect(
      sharedGroups(groups, find("name:zoe")).map((row) => [
        row.memberId,
        row.amount,
      ]),
    ).toEqual([
      ["t1", -500],
      ["o1", 0],
      ["o2", 0],
    ]);
  });
});

it("offers the groups in use where the person is not yet", () => {
  expect(groupsWithout(groups, find("abc")).map(({ id }) => id)).toEqual([
    "work",
  ]);
  expect(groupsWithout(groups, find("name:zoe")).map(({ id }) => id)).toEqual([
    "flat",
    "work",
  ]);
});

describe("memberFrom", () => {
  it("brings the account along", () => {
    const member = memberFrom(find("abc"));
    expect(member).toMatchObject({
      known: find("abc").spots[0],
      name: find("abc").name,
    });
    expect(isUlid(member.id)).toBe(true);
  });
  it("makes an open spot of a name", () => {
    expect(memberFrom(find("name:zoe"))).not.toHaveProperty("known");
  });
});
