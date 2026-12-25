import { describe, expect, it } from "vitest";

import type { Group, Member } from "../../lib/client";
import {
  actionsFor,
  isLastAccount,
  paymentOf,
  removalOf,
  sortMembers,
} from "./members";

const member = (id: string, more: Partial<Member> = {}) =>
  ({
    id,
    account: false,
    owner: false,
    archived: false,
    balance: 0,
    used: false,
    ...more,
  }) as Member;
const group = (...members: Member[]) => ({ me: "me", members }) as Group;

it("puts me first and those who left aside", () => {
  const { here, left } = sortMembers(
    group(
      member("a"),
      member("x", { archived: true }),
      member("b"),
      member("me"),
    ),
  );
  expect(here.map(({ id }) => id)).toEqual(["me", "a", "b"]);
  expect(left.map(({ id }) => id)).toEqual(["x"]);
});

describe("actionsFor", () => {
  const spot = member("a");
  const friend = member("b", { account: true });
  const as = (me: Partial<Member>, other: Member) =>
    actionsFor(group(member("me", { account: true, ...me }), other), other);

  it("lets me rename myself", () => {
    const me = member("me", { account: true, owner: true });
    expect(actionsFor(group(me), me)).toEqual(["rename"]);
  });
  it("lets me take over a spot only while mine is unused", () => {
    expect(as({}, spot)).toEqual(["rename", "invite", "claim", "remove"]);
    expect(as({ used: true }, spot)).toEqual(["rename", "invite", "remove"]);
  });
  it("lets only the owner remove an account", () => {
    expect(as({}, friend)).toEqual([]);
    expect(as({ owner: true }, friend)).toEqual(["remove"]);
    expect(actionsFor(group(friend), friend)).toEqual([]);
  });
});

it("knows what removing somebody needs", () => {
  expect(removalOf(member("a"))).toBe("undo");
  expect(removalOf(member("a", { used: true }))).toBe("ask");
  expect(removalOf(member("a", { balance: 5, used: true }))).toBe("settle");
  expect(removalOf(member("a", { account: true, balance: 5 }))).toBe("ask");
});

it("finds the largest payment of somebody", () => {
  const all = group(
    member("me", { balance: -100 }),
    member("a", { balance: -900 }),
    member("b", { balance: 1000 }),
    member("c"),
  );
  expect(paymentOf(all, "b")).toEqual({ from: "a", to: "b", amount: 900 });
  expect(paymentOf(all, "me")).toEqual({ from: "me", to: "b", amount: 100 });
  expect(paymentOf(all, "c")).toBeUndefined();
});

it("notices the last account", () => {
  const me = member("me", { account: true });
  expect(isLastAccount(group(me, member("a")))).toBe(true);
  expect(isLastAccount(group(me, member("a", { account: true })))).toBe(false);
});
