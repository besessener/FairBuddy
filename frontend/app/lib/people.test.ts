import { expect, test } from "vitest";
import type { Group, Member } from "./client";
import { isUlid } from "./domain/ids";
import { newProfile } from "./newProfile";
import { people, personKey } from "./people";

const spot = (
  id: string,
  name: string,
  balance: number,
  change: Partial<Member> = {},
): Member =>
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
const group = (id: string, currency: string, ...members: Member[]) =>
  ({ id, currency, me: "me", members }) as Group;
const ben = { account: true, personId: "abc", emoji: "🐻", imageId: "photo" };

const trip = group(
  "trip",
  "EUR",
  spot("me", "Ada", -500),
  spot("t1", "Zoe", 800),
  spot("t2", "Ben", -300, ben),
  spot("t3", "Old", 0, { archived: true }),
);
const flat = group(
  "flat",
  "EUR",
  spot("me", "Ada", 700),
  spot("f1", "Benny", -200, ben),
  spot("f2", "zoe", -500),
);
const work = group(
  "work",
  "CZK",
  spot("me", "Ada", 9),
  spot("w1", "Benjamin", -9, ben),
  spot("w2", "Mia", 0),
);

test("a person has one row, whatever the groups call them", () => {
  expect(people([trip, flat, work], [])).toEqual([
    {
      key: "abc",
      name: "Ben",
      emoji: "🐻",
      imageId: "photo",
      color: "sky",
      account: true,
      spots: [
        { groupId: "trip", memberId: "t2" },
        { groupId: "flat", memberId: "f1" },
        { groupId: "work", memberId: "w1" },
      ],
      balances: { EUR: 200, CZK: 9 },
    },
    {
      key: "name:mia",
      name: "Mia",
      emoji: null,
      color: "sky",
      account: false,
      spots: [{ groupId: "work", memberId: "w2" }],
      balances: {},
    },
    {
      key: "name:zoe",
      name: "Zoe",
      emoji: null,
      color: "sky",
      account: false,
      spots: [
        { groupId: "trip", memberId: "t1" },
        { groupId: "flat", memberId: "f2" },
      ],
      balances: {},
    },
  ]);
  expect(people([trip], [])[1]?.balances).toEqual({ EUR: -500 });
});

test("hidden people are left out", () => {
  expect(
    people([trip, flat, work], ["name:zoe", "abc"]).map(({ name }) => name),
  ).toEqual(["Mia"]);
});

test("equal names are listed by key", () => {
  const twins = group(
    "g",
    "EUR",
    spot("a", "Tom", 0),
    spot("b", "Tom", 0, { personId: "b" }),
    spot("c", "Tom", 0, { personId: "a" }),
  );
  expect(people([twins], []).map(({ key }) => key)).toEqual([
    "a",
    "b",
    "name:tom",
  ]);
});

test("the key of an open spot is its name", () => {
  expect(personKey({ personId: null, name: "ZOË" })).toBe("name:zoë");
  expect(personKey({ personId: "abc", name: "Ben" })).toBe("abc");
});

test("a new profile needs only a name", () => {
  const { color, emoji, ...profile } = newProfile("Ada", ["cs-CZ"]);
  expect(profile).toEqual({
    name: "Ada",
    imageId: null,
    currency: "CZK",
    hidden: [],
  });
  expect(emoji).toMatch(/^\p{Extended_Pictographic}$/u);
  const others = Array.from({ length: 500 }, () => newProfile("Ben", []).emoji);
  expect(others).not.toContain(undefined);
  // Enough that five new people hardly share one.
  expect(new Set(others).size).toBeGreaterThan(35);
  expect(color).toMatch(/^[a-z]+$/);
  expect(isUlid(color)).toBe(false);
});
