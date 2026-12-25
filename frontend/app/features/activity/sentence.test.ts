import { describe, expect, it } from "vitest";

import type { Activity, ActivityType, Group } from "../../lib/client";
import { messages } from "./messages";
import { sentenceOf } from "./sentence";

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
      count: 3,
    });
    expect(say({ entry: entry("expense", "") })).toMatchObject({
      title: "",
      member: "",
      count: 0,
    });
  });
});
