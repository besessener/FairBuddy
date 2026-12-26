import { describe, expect, it } from "vitest";

import type { Activity, ActivityType, Group } from "../../lib/client";
import { messages } from "./messages";
import { sentenceOf, subjectOf } from "./sentence";

const group = { me: "me" } as Group;
const ME = { id: "me", name: "Ada" };
const BEN = { id: "ben", name: "Ben" };
const say = (change: Partial<Activity>) =>
  sentenceOf(
    {
      type: "entry.created",
      actor: BEN,
      entry: null,
      rule: null,
      member: null,
      changes: [],
      count: null,
      ...change,
    } as Activity,
    group,
  );
const entry = (kind: string, title = "Dinner") =>
  ({ id: "e", kind, title }) as Activity["entry"];

// Complete, or it does not compile.
const TYPES = Object.keys({
  "group.created": 1,
  "group.updated": 1,
  "group.deleted": 1,
  "group.restored": 1,
  "member.added": 1,
  "member.joined": 1,
  "member.renamed": 1,
  "member.left": 1,
  "member.removed": 1,
  "entry.created": 1,
  "entry.updated": 1,
  "entry.deleted": 1,
  "entry.restored": 1,
  "entry.confirmed": 1,
  "entry.image": 1,
  "entries.imported": 1,
  "rule.created": 1,
  "rule.updated": 1,
  "rule.deleted": 1,
  "rule.paused": 1,
} satisfies Record<ActivityType, 1>) as ActivityType[];

describe("sentenceOf", () => {
  it.each(TYPES)("has its own text for %s, by others and by me", (type) => {
    const [first, second] = type.split(".");
    const base = first + second![0]!.toUpperCase() + second!.slice(1);
    const [theirs, mine] = [BEN, ME].map(
      (actor) => say({ type, actor, member: { id: "mia", name: "Mia" } }).key,
    );
    expect(theirs).toBe(base);
    expect(mine).toBe(type === "rule.paused" ? base : `${base}ByMe`);
    expect(messages.en).toHaveProperty(theirs!);
    expect(messages.en).toHaveProperty(mine!);
  });

  it("only says that there was something when a newer version has written it", () => {
    const type = "entry.commented" as ActivityType;
    const keys = [BEN, ME, null].map((actor) => say({ type, actor }).key);
    expect(keys).toEqual([
      "somethingChanged",
      "somethingChangedByMe",
      "somethingHappened",
    ]);
    for (const key of keys) expect(messages.en).toHaveProperty(key);
  });

  it("speaks of payments as payments", () => {
    const payment = entry("payment", "");
    const keys = (["created", "deleted", "restored", "updated"] as const).map(
      (what) => say({ type: `entry.${what}`, entry: payment }).key,
    );
    expect(keys).toEqual([
      "paymentCreated",
      "paymentDeleted",
      "paymentRestored",
      "entryUpdated",
    ]);
    expect(say({ entry: entry("refund") }).key).toBe("entryCreated");
  });

  const MIA = { id: "mia", name: "Mia" };
  const paid = (
    type: ActivityType,
    actor: typeof ME,
    payer: typeof ME,
    payee: typeof ME,
    changes: Activity["changes"] = [],
  ) =>
    say({
      type,
      actor,
      changes,
      entry: { ...entry("payment", "")!, payer, payee },
    });

  it.each([
    [ME, BEN, "paidByMe"],
    [BEN, ME, "paidToMe"],
    [BEN, MIA, "paid"],
  ])("tells who paid whom: %j to %j", (payer, payee, key) => {
    // Both sides can write it down.
    for (const actor of [payer, payee]) {
      expect(paid("entry.created", actor, payer, payee)).toMatchObject({
        key,
        payer: payer.name,
        payee: payee.name,
      });
    }
  });

  it("names whoever wrote down a payment between others", () => {
    const LEO = { id: "leo", name: "Leo" };
    const by = (actor: typeof ME, payer: typeof ME, payee: typeof ME) =>
      paid("entry.created", actor, payer, payee).key;
    expect(by(LEO, BEN, MIA)).toBe("told");
    expect(by(ME, BEN, MIA)).toBe("toldByMe");
    expect(by(LEO, ME, MIA)).toBe("toldOfMe");
    expect(by(LEO, BEN, ME)).toBe("toldToMe");
  });

  it("tells the payer what became of the payment", () => {
    const denied: Activity["changes"] = [
      { field: "confirmed", from: false, to: null },
    ];
    const gone = (actor: typeof ME, payer: typeof ME, payee: typeof ME) =>
      paid("entry.deleted", actor, payer, payee, denied).key;
    expect(gone(BEN, ME, BEN)).toBe("deniedOfMe");
    expect(gone(ME, BEN, ME)).toBe("deniedByMe");
    expect(gone(MIA, BEN, MIA)).toBe("denied");
    // Deleting it for another reason says nothing about the money.
    expect(paid("entry.deleted", BEN, BEN, ME).key).toBe("paymentDeleted");

    const confirmed = (actor: typeof ME, payer: typeof ME) =>
      paid("entry.confirmed", actor, payer, actor).key;
    expect(confirmed(BEN, ME)).toBe("paymentConfirmedOfMe");
    expect(confirmed(ME, BEN)).toBe("paymentConfirmedByMe");
    expect(confirmed(MIA, BEN)).toBe("paymentConfirmed");
    expect(paid("entry.updated", BEN, BEN, ME).key).toBe("entryUpdated");
  });

  it("says that nobody did it when a rule did", () => {
    expect(say({ actor: null, entry: entry("expense") })).toMatchObject({
      key: "entryAutomatic",
      actor: "",
      title: "Dinner",
    });
    expect(say({ actor: null, type: "rule.paused" }).key).toBe("rulePaused");
  });

  it("tells who was renamed by whom", () => {
    const changes = [
      { field: "color" as const, from: "x", to: "y" },
      { field: "name" as const, from: "Benny", to: "Ben" },
    ];
    const renamed = { type: "member.renamed", changes } as const;
    expect(say({ ...renamed, member: BEN })).toMatchObject({
      key: "memberRenamedSelf",
      from: "Benny",
      to: "Ben",
    });
    expect(say({ ...renamed, member: ME, actor: ME }).key).toBe(
      "memberRenamedSelfByMe",
    );
    expect(say({ ...renamed, member: ME }).key).toBe("memberRenamed");
  });

  it("speaks to me when somebody added me", () => {
    expect(say({ type: "member.added", member: ME }).key).toBe("memberAddedMe");
    expect(say({ type: "member.added", member: ME, actor: ME }).key).toBe(
      "memberAddedByMe",
    );
  });

  it("carries the words", () => {
    expect(
      say({
        type: "rule.created",
        member: BEN,
        rule: { title: "Rent" } as Activity["rule"],
        count: 3,
      }),
    ).toEqual({
      key: "ruleCreated",
      actor: "Ben",
      title: "Rent",
      member: "Ben",
      from: "",
      to: "",
      payer: "",
      payee: "",
      count: 3,
    });
    expect(say({ entry: entry("expense", "") })).toMatchObject({
      title: "",
      member: "",
      count: 0,
    });
  });
});

describe("subjectOf", () => {
  const MIA = { id: "mia", name: "Mia" };
  const of = (actor: typeof ME, payer: typeof ME, payee: typeof ME) =>
    subjectOf(
      {
        ...{ type: "entry.created", actor, changes: [] },
        entry: { ...entry("payment"), payer, payee },
      } as unknown as Activity,
      group,
    );

  it("is whoever paid, also when the other one wrote it down", () => {
    expect(of(ME, BEN, ME)).toBe(BEN);
    expect(of(BEN, ME, BEN)).toBe(ME);
    expect(of(BEN, BEN, MIA)).toBe(BEN);
  });

  it("is whoever did it otherwise", () => {
    expect(of(MIA, BEN, ME)).toBe(MIA);
    const added = { type: "entry.created", actor: BEN, changes: [] };
    const plain = { ...added, entry: entry("expense") } as unknown as Activity;
    expect(subjectOf(plain, group)).toBe(BEN);
  });
});
