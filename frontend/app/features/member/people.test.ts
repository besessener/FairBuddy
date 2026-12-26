import { describe, expect, it } from "vitest";

import type { Group, Member } from "../../lib/client";
import { isUlid } from "../../lib/domain/ids";
import {
  type Choice,
  choiceFrom,
  choiceOf,
  repeatedName,
  roomFor,
  splitNames,
  suggestions,
  textError,
  toMembers,
} from "./people";

it.each([
  ["Mia, Tom, An", ["Mia", "Tom"], "An"],
  ["Mia;Tom\nAna,", ["Mia", "Tom", "Ana"], ""],
  [" , ,, Mia", [], "Mia"],
  ["Mia Maria ", [], "Mia Maria "],
])("splits %j", (text, done, rest) => {
  expect(splitNames(text)).toEqual({ done, rest });
});

it("says why a name cannot be used", () => {
  expect(textError("name", "Mia")).toBeNull();
  expect(textError("name", " ")).toBe("required");
  expect(textError("name", "x".repeat(41))).toBe("length");
  expect(textError("groupName", "x".repeat(41))).toBeNull();
  expect(textError("name", "a\u202eb")).toBe("characters");
});

it("finds a name that is there twice", () => {
  const names = (...all: string[]) => all.map((name) => ({ name }));
  expect(repeatedName(names("Tom", "Mia"), ["Ada"])).toBeNull();
  expect(repeatedName(names("Tom", " ada"), ["Ada "])).toBe(" ada");
  expect(repeatedName(names("Tom", "tom"), [])).toBe("tom");
});

it("counts the free places", () => {
  const members = [{ archived: false }, { archived: true }] as Member[];
  expect(roomFor({ members }, 50)).toBe(49);
  expect(roomFor({ members: [...members, members[0]!] }, 50)).toBe(48);
  expect(roomFor(null, 50)).toBe(49);
});

describe("suggestions", () => {
  const person = (id: string, name: string, more: Partial<Member> = {}) =>
    ({
      id,
      name,
      emoji: null,
      color: "sky",
      account: false,
      archived: false,
      personId: null,
      balance: 0,
      ...more,
    }) as Member;
  const group = (id: string, ...members: Member[]) =>
    ({
      id,
      me: "me",
      currency: "EUR",
      members: [person("me", "Ada", { personId: "p0" }), ...members],
    }) as Group;
  const mia = { account: true, personId: "p1", emoji: "🦉", imageId: "photo" };
  const groups = [
    group("g1", person("t1", "Tom"), person("m1", "Mia", mia)),
    group("g2", person("m2", "Mia", mia)),
  ];
  const suggest = (more: Partial<Parameters<typeof suggestions>[0]> = {}) =>
    suggestions({
      groups,
      hidden: [],
      group: null,
      choices: [],
      typed: "",
      ...more,
    });
  const names = (found: { name: string }[]) => found.map(({ name }) => name);

  it("starts with those I share most groups with", () => {
    expect(names(suggest())).toEqual(["Mia", "Tom"]);
  });
  it("brings the account along", () => {
    const [first, second] = suggest();
    expect(first).toMatchObject({ emoji: "🦉", color: "sky" });
    expect(first!.known).toEqual({ groupId: "g1", memberId: "m1" });
    expect(second).not.toHaveProperty("known");
    const choice = choiceFrom(first!);
    expect(choice).toMatchObject({
      key: first!.key,
      emoji: "🦉",
      imageId: "photo",
    });
    expect(toMembers([choice])).toEqual([
      { id: choice.id, name: "Mia", known: first!.known },
    ]);
    expect(choiceFrom(second!)).not.toHaveProperty("known");
  });
  it("leaves out whoever is chosen, in the group or hidden", () => {
    const [first] = suggest();
    expect(names(suggest({ choices: [choiceFrom(first!)] }))).toEqual(["Tom"]);
    expect(names(suggest({ group: groups[1]! }))).toEqual(["Tom"]);
    expect(names(suggest({ hidden: [first!.key] }))).toEqual(["Tom"]);
  });
  it("offers somebody again who has left", () => {
    const left = group("g3", person("m3", "Mia", { ...mia, archived: true }));
    expect(names(suggest({ group: left }))).toContain("Mia");
  });
  it("follows what is typed", () => {
    expect(names(suggest({ typed: " tO" }))).toEqual(["Tom"]);
    expect(suggest({ typed: "x" })).toEqual([]);
  });
  it("shows eight at most", () => {
    const many = [..."abcdefghij"].map((name) => person(name, name));
    expect(suggest({ groups: [group("g", ...many)] })).toHaveLength(8);
  });
});

it("makes an open spot of a typed name", () => {
  const choice: Choice = choiceOf("Tom");
  expect(isUlid(choice.id)).toBe(true);
  expect(choice).toEqual({
    id: choice.id,
    name: "Tom",
    key: null,
    emoji: null,
    color: null,
    imageId: null,
  });
  expect(toMembers([choice])).toEqual([{ id: choice.id, name: "Tom" }]);
});
