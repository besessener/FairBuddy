import { describe, expect, test } from "vitest";
import type { DefaultSplit, Group, Member } from "../client";
import { addMember, applyDeltas, claimMember, removeMember } from "./groups";

const spot = (id: string, change: Partial<Member> = {}): Member => ({
  id,
  name: `Name ${id}`,
  emoji: null,
  color: "sky",
  imageId: null,
  account: false,
  owner: false,
  archived: false,
  personId: null,
  balance: 0,
  used: false,
  ...change,
});
const account = (id: string, change: Partial<Member> = {}) =>
  spot(id, {
    account: true,
    personId: `person ${id}`,
    emoji: "🙂",
    imageId: `photo ${id}`,
    ...change,
  });
const group = (
  members: Member[],
  defaultSplit: DefaultSplit = { mode: "equal" },
): Group => ({ id: "G", me: "A", members, defaultSplit, version: 7 }) as Group;
const find = (from: Group, id: string) =>
  from.members.find((member) => member.id === id);
const shares = (values: Record<string, number>): DefaultSplit => ({
  mode: "shares",
  values,
});

describe("addMember", () => {
  test("adds an open spot at the end", () => {
    const after = addMember(group([account("A")]), { id: "1", name: "Ben" });
    expect(after.version).toBe(8);
    expect(after.members[1]).toEqual(
      spot("1", { name: "Ben", color: "coral" }),
    );
  });

  test("does nothing the second time", () => {
    const before = group([account("A")]);
    expect(addMember(before, { id: "A", name: "Ben" })).toBe(before);
  });

  test("a new person gets one share, and percentages no longer fit", () => {
    const next = { id: "B", name: "Ben" };
    expect(
      addMember(group([account("A")], shares({ A: 2 })), next).defaultSplit,
    ).toEqual(shares({ A: 2, B: 1 }));
    expect(
      addMember(
        group([account("A")], { mode: "percent", values: { A: 10_000 } }),
        next,
      ).defaultSplit,
    ).toEqual({ mode: "equal" });
  });
});

describe("removeMember", () => {
  test("a spot nobody needs is deleted", () => {
    for (const unused of [spot("B"), account("B")]) {
      const after = removeMember(
        group([account("A"), unused], shares({ A: 1, B: 1 })),
        "B",
      );
      expect(after.members.map(({ id }) => id)).toEqual(["A"]);
      expect(after.defaultSplit).toEqual(shares({ A: 1 }));
      expect(after.version).toBe(8);
    }
  });

  test("a settled spot is archived and loses its account", () => {
    const before = group(
      [account("A"), account("B", { used: true })],
      shares({ A: 0, B: 1 }),
    );
    const after = removeMember(before, "B");
    expect(find(after, "B")).toEqual(
      spot("B", { used: true, archived: true, emoji: "🙂" }),
    );
    expect(after.defaultSplit).toEqual({ mode: "equal" });
  });

  test("a spot that only a recurring expense names is archived", () => {
    const before = group([account("A"), spot("B")], shares({ A: 1, B: 1 }));
    const after = removeMember(before, "B", true);
    expect(find(after, "B")).toEqual(spot("B", { archived: true }));
    expect(after.defaultSplit).toEqual(shares({ A: 1 }));
    expect(removeMember(after, "B", true)).toBe(after);
    expect(find(removeMember(after, "B"), "B")).toBeUndefined();
  });

  test("an open balance keeps the spot open", () => {
    const split: DefaultSplit = {
      mode: "percent",
      values: { A: 5000, B: 5000 },
    };
    const after = removeMember(
      group([account("A"), account("B", { used: true, balance: -5 })], split),
      "B",
    );
    expect(find(after, "B")).toEqual(
      spot("B", { used: true, balance: -5, emoji: "🙂" }),
    );
    expect(after.defaultSplit).toEqual(split);
    expect(after.version).toBe(8);
  });

  test("the account that joined first inherits the group", () => {
    const members = [
      account("A", { owner: true, used: true, balance: 5 }),
      spot("B"),
      account("C"),
      account("D"),
    ];
    const after = removeMember(group(members), "A");
    expect(
      after.members.filter((member) => member.owner).map(({ id }) => id),
    ).toEqual(["C"]);
    expect(
      removeMember(group([account("A"), account("B")]), "B").members.some(
        ({ owner }) => owner,
      ),
    ).toBe(false);
  });

  test("nothing changes for an open spot with a balance, an archived one or a stranger", () => {
    const before = group([
      account("A"),
      spot("B", { used: true, balance: 5 }),
      spot("C", { used: true, archived: true }),
    ]);
    for (const id of ["B", "C", "X"])
      expect(removeMember(before, id)).toBe(before);
    expect(
      find(removeMember(group([spot("B", { used: true })]), "B"), "B")
        ?.archived,
    ).toBe(true);
  });
});

describe("claimMember", () => {
  test("I take over the spot with its name and balance", () => {
    const mine = account("A", { owner: true, color: "rose" });
    const open = spot("B", { used: true, archived: true, name: "Ben" });
    const other = account("C");
    const after = claimMember(
      group([mine, open, other], shares({ A: 3, C: 2 })),
      "B",
    );
    expect(after.me).toBe("B");
    expect(after.members).toEqual([
      { ...mine, id: "B", name: "Ben", used: true },
      other,
    ]);
    expect(after.defaultSplit).toEqual(shares({ B: 1, C: 2 }));
    expect(after.version).toBe(8);
  });

  test("my own spot is mine already", () => {
    const before = group([account("A")]);
    expect(claimMember(before, "A")).toBe(before);
    expect(claimMember({ ...before, me: "X" }, "A")).toEqual({
      ...before,
      me: "X",
    });
  });
});

describe("applyDeltas", () => {
  test("moves balances and marks who is named, without a new version", () => {
    const before = group([account("A", { balance: 10 }), spot("B"), spot("C")]);
    const after = applyDeltas(before, { A: 5, B: 0 });
    expect(after.members).toEqual([
      account("A", { balance: 15, used: true }),
      spot("B", { used: true }),
      before.members[2],
    ]);
    expect(after.version).toBe(7);
  });

  test("an archived spot reopens as soon as it owes something", () => {
    const before = group(
      [account("A"), spot("B", { archived: true, used: true })],
      shares({ A: 2 }),
    );
    const after = applyDeltas(before, { A: 5, B: -5 });
    expect(find(after, "B")?.archived).toBe(false);
    expect(after.defaultSplit).toEqual(shares({ A: 2, B: 1 }));
    expect(after.version).toBe(8);
    expect(find(applyDeltas(before, { B: 0 }), "B")?.archived).toBe(true);
  });
});
