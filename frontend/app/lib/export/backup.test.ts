import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type {
  ApiClient,
  Group,
  GroupInput,
  Member,
  NewEntry,
  Rule,
  RuleInput,
} from "../client";
import { setClock } from "../clock";
import { ApiError } from "../data/retry";
import { effect } from "../domain/entry";
import { isUlid } from "../domain/ids";
import { ulid } from "../ulid";
import { importBackup, parseBackup, withFreshIds, type Backup } from "./backup";

beforeEach(() => setClock(() => Date.UTC(2026, 5, 15)));
afterEach(() => {
  setClock(null);
  vi.restoreAllMocks();
});

const [ADA, BEN, CAT] = ["ADA0", "BEN0", "CAR0"].map(
  (end) => `01JGMEMBER000000000000${end}`,
) as [string, string, string];
const GROUP = "01JGGR0VP00000000000000000";
const id = (kind: "E" | "R", number: number) =>
  `01JG${kind}00000000000000000${String(number).padStart(4, "0")}`;

const dinner: NewEntry = {
  id: id("E", 1),
  kind: "expense",
  title: "Dinner",
  category: "food",
  note: "",
  date: "2026-06-01",
  amount: 1000,
  currency: "EUR",
  rate: null,
  baseAmount: 1000,
  payers: { [ADA]: 1000 },
  split: { mode: "equal", members: [ADA, BEN, CAT] },
  method: null,
};
const bill: NewEntry = {
  ...dinner,
  id: id("E", 2),
  split: {
    mode: "items",
    members: [ADA, BEN],
    items: [{ name: "Pizza", price: 900, units: { [BEN]: 2 } }],
  },
};
const payment: NewEntry = {
  ...dinner,
  id: id("E", 3),
  kind: "payment",
  category: null,
  method: "paypal",
  payers: { [CAT]: 1000 },
  split: { mode: "exact", values: { [ADA]: 1000 } },
};
const rent: RuleInput & { paused: boolean } = {
  id: id("R", 1),
  every: "month",
  start: "2026-01-31",
  end: null,
  from: "2026-06-30",
  paused: false,
  template: {
    title: "Rent",
    note: "",
    category: "home",
    amount: 900,
    payers: { [ADA]: 900 },
    split: { mode: "percent", values: { [ADA]: 5000, [BEN]: 5000 } },
  },
};
const backup = (change: Partial<Backup["groups"][number]> = {}): Backup => ({
  format: "fairbuddy",
  version: 1,
  exportedAt: "2026-06-15T00:00:00Z",
  groups: [
    {
      group: {
        id: GROUP,
        name: "Flat 12",
        emoji: "🏠",
        color: "sky",
        currency: "EUR",
        me: { id: ADA, name: "Ada" },
        members: [
          { id: BEN, name: "Ben" },
          { id: CAT, name: "Cat" },
        ],
      },
      defaultSplit: { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } },
      archived: [CAT],
      entries: [dinner, bill, payment],
      rules: [rent],
      ...change,
    },
  ],
});

describe("parseBackup", () => {
  const read = (value: unknown) => parseBackup(JSON.stringify(value));

  test("reads what was written", () => {
    expect(read(backup())).toEqual(backup());
    expect(
      read(
        backup({
          defaultSplit: { mode: "equal" },
          rules: [{ ...rent, from: undefined }],
        }),
      ),
    ).not.toBeNull();
    expect(read({ ...backup(), groups: [] })).not.toBeNull();
  });

  test("refuses what is no backup", () => {
    expect(parseBackup("")).toBeNull();
    expect(parseBackup("{")).toBeNull();
    for (const value of [
      null,
      [],
      1,
      {},
      { ...backup(), version: 2 },
      { ...backup(), format: "other" },
    ]) {
      expect(read(value)).toBeNull();
    }
    expect(read({ ...backup(), extra: 1 })).toBeNull();
    expect(read({ ...backup(), exportedAt: 1 })).toBeNull();
    expect(read({ ...backup(), exportedAt: "someday" })).toBeNull();
    expect(read({ ...backup(), groups: {} })).toBeNull();
    expect(
      read({ ...backup(), groups: [...backup().groups, ...backup().groups] }),
    ).toBeNull();
  });

  const { group } = backup().groups[0] as Backup["groups"][number];
  test.each<[string, object]>([
    ["group id", { group: { ...group, id: "x" } }],
    ["group name", { group: { ...group, name: " " } }],
    ["emoji", { group: { ...group, emoji: "" } }],
    ["colour", { group: { ...group, color: "black" } }],
    ["currency", { group: { ...group, currency: "XXX" } }],
    ["unknown field", { group: { ...group, owner: true } }],
    [
      "person without a name",
      { group: { ...group, me: { id: ADA, name: "" } } },
    ],
    [
      "same person twice",
      {
        group: {
          ...group,
          members: [...group.members, { id: BEN, name: "Ben" }],
        },
      },
    ],
    ["archived stranger", { archived: [GROUP] }],
    ["myself archived", { archived: [ADA], defaultSplit: { mode: "equal" } }],
    [
      "default split for somebody archived",
      { defaultSplit: { mode: "shares", values: { [CAT]: 1 } } },
    ],
    [
      "default split that does not add up",
      { defaultSplit: { mode: "percent", values: { [ADA]: 1 } } },
    ],
    ["default split without a mode", { defaultSplit: { values: {} } }],
    ["entries that are no list", { entries: "none" }],
    ["same entry twice", { entries: [dinner, dinner] }],
    [
      "entry that does not add up",
      { entries: [{ ...dinner, payers: { [ADA]: 999 } }] },
    ],
    [
      "entry with a stranger",
      { entries: [{ ...dinner, payers: { [GROUP]: 1000 } }] },
    ],
    ["entry id", { entries: [{ ...dinner, id: 5 }] }],
    ["entry kind", { entries: [{ ...dinner, kind: "gift" }] }],
    ["entry category", { entries: [{ ...dinner, category: "fun" }] }],
    ["entry title", { entries: [{ ...dinner, title: null }] }],
    ["entry note", { entries: [{ ...dinner, note: 1 }] }],
    ["entry date", { entries: [{ ...dinner, date: 20260601 }] }],
    ["entry amount as text", { entries: [{ ...dinner, amount: "1000" }] }],
    [
      "entry amount in the main currency",
      { entries: [{ ...dinner, baseAmount: null }] },
    ],
    ["entry currency", { entries: [{ ...dinner, currency: null }] }],
    [
      "entry rate as a number",
      { entries: [{ ...dinner, currency: "USD", rate: 1 }] },
    ],
    ["entry method", { entries: [{ ...payment, method: "card" }] }],
    ["entry without a field", { entries: [{ ...dinner, method: undefined }] }],
    ["payers that are a list", { entries: [{ ...dinner, payers: [1000] }] }],
    ["payer id", { entries: [{ ...dinner, payers: { ada: 1000 } }] }],
    [
      "split mode",
      { entries: [{ ...dinner, split: { mode: "half", members: [ADA] } }] },
    ],
    [
      "split members",
      { entries: [{ ...dinner, split: { mode: "equal", members: ["ada"] } }] },
    ],
    [
      "split without values",
      { entries: [{ ...dinner, split: { mode: "shares" } }] },
    ],
    [
      "item price",
      {
        entries: [
          {
            ...bill,
            split: {
              ...bill.split,
              items: [{ name: "a", price: "1", units: {} }],
            },
          },
        ],
      },
    ],
    ["same rule twice", { rules: [rent, rent] }],
    ["rule interval", { rules: [{ ...rent, every: "day" }] }],
    ["rule start", { rules: [{ ...rent, start: "2026-02-30" }] }],
    ["rule end", { rules: [{ ...rent, end: "soon" }] }],
    [
      "rule that ends before it starts",
      { rules: [{ ...rent, end: "2026-01-30" }] },
    ],
    ["rule first day", { rules: [{ ...rent, from: 5 }] }],
    ["rule without pause", { rules: [{ ...rent, paused: null }] }],
    [
      "rule amount",
      { rules: [{ ...rent, template: { ...rent.template, amount: 0 } }] },
    ],
    [
      "rule without a category",
      { rules: [{ ...rent, template: { ...rent.template, category: null } }] },
    ],
  ])("refuses a wrong %s", (_, change) => {
    expect(read(backup(change))).toBeNull();
  });

  test("every kind of entry, payment, split and rule is read", () => {
    const refund = { ...dinner, kind: "refund" } as const;
    const splits: NewEntry["split"][] = [
      { mode: "shares", values: { [ADA]: 0, [BEN]: 3 } },
      { mode: "percent", values: { [ADA]: 2500, [BEN]: 7500 } },
      { mode: "exact", values: { [ADA]: 1, [BEN]: 999 } },
    ];
    const entries = [
      refund,
      ...splits.map((split) => ({ ...dinner, split })),
      ...(["paypal", "bank", "cash", "other"] as const).map((method) => ({
        ...payment,
        method,
      })),
    ].map((entry, index) => ({ ...entry, id: id("E", index) }));
    const rules = (["week", "month", "year"] as const).map((every, index) => ({
      ...rent,
      every,
      paused: index === 0,
      end: rent.start,
      id: id("R", index),
    }));
    const defaultSplit = {
      mode: "percent",
      values: { [ADA]: 5000, [BEN]: 5000 },
    } as const;
    const full = backup({ entries, rules, defaultSplit });
    expect(read(full)).toEqual(full);
  });

  test("one wrong part among good ones is enough", () => {
    const good = backup().groups[0] as Backup["groups"][number];
    const wrong = { ...dinner, id: id("E", 9), baseAmount: 1 };
    expect(read(backup({ entries: [dinner, wrong] }))).toBeNull();
    expect(
      read(
        backup({
          rules: [rent, { ...rent, id: id("R", 2), end: "2026-01-30" }],
        }),
      ),
    ).toBeNull();
    expect(read(backup({ archived: [CAT, GROUP] }))).toBeNull();
    expect(
      read({ ...backup(), groups: [good, { ...good, entries: [wrong] }] }),
    ).toBeNull();
    const values = { [ADA]: 1, [CAT]: 1 };
    expect(
      read(backup({ defaultSplit: { mode: "shares", values } })),
    ).toBeNull();
  });

  test("lists have the limits of a group", () => {
    const people = (count: number) => {
      const members = Array.from({ length: count }, () => ({
        id: ulid(),
        name: "Tom",
      }));
      return backup({
        group: { ...group, members: [...group.members, ...members] },
      });
    };
    expect(read(people(97))).not.toBeNull();
    expect(read(people(98))).toBeNull();
    const rules = (count: number) =>
      backup({
        rules: Array.from({ length: count }, () => ({ ...rent, id: ulid() })),
      });
    expect(read(rules(50))).not.toBeNull();
    expect(read(rules(51))).toBeNull();
  });

  test("names of the language itself are unknown fields too", () => {
    for (const name of ["constructor", "toString", "__proto__"]) {
      const text = JSON.stringify(backup());
      for (const place of ['"name":"Flat 12"', '"every":"month"']) {
        expect(text).toContain(place);
        const changed = text.replace(place, `"${name}":"2026-01-01",${place}`);
        expect(parseBackup(changed), `${name} at ${place}`).toBeNull();
      }
    }
  });

  test("a rule that names somebody who was deleted does not spoil the rest", () => {
    const rentFor = (split: RuleInput["template"]["split"], payer = ADA) => ({
      ...rent,
      template: { ...rent.template, payers: { [payer]: 900 }, split },
    });
    const members = [ADA, BEN, GROUP];
    const [good] = backup().groups;
    const equal = rentFor({ mode: "equal", members });
    const file = { ...backup(), groups: [{ ...good, rules: [equal] }] };
    expect(read(file)?.groups[0]?.rules).toEqual([
      rentFor({ mode: "equal", members: [ADA, BEN] }),
    ]);
    const lost = rentFor({ mode: "equal", members }, GROUP);
    expect(
      read(backup({ rules: [lost, { ...rent, id: id("R", 2) }] })),
    ).toEqual(backup({ rules: [{ ...rent, id: id("R", 2) }] }));
  });

  test("an old rule and one with an end are fine", () => {
    expect(
      read(
        backup({
          rules: [{ ...rent, start: "2010-01-31", end: "2026-12-31" }],
        }),
      ),
    ).not.toBeNull();
  });
});

describe("withFreshIds", () => {
  test("changes every id and nothing else", () => {
    const before = backup();
    const after = withFreshIds(before);
    const idsOf = (value: Backup) => [
      ...new Set(JSON.stringify(value).match(/[0-7][0-9A-HJKMNP-TV-Z]{25}/g)),
    ];
    const [old, fresh] = [idsOf(before), idsOf(after)];
    expect(fresh).toHaveLength(old.length);
    expect(fresh.every(isUlid)).toBe(true);
    expect(fresh.filter((one) => old.includes(one))).toEqual([]);
    const back = old.reduce(
      (text, one, index) => text.replaceAll(fresh[index] ?? "", one),
      JSON.stringify(after),
    );
    expect(JSON.parse(back)).toEqual(before);
    expect(parseBackup(JSON.stringify(after))).toEqual(after);
    expect(before).toEqual(backup());
  });

  test("everybody keeps their odd cents and entries their order", () => {
    const entries = [0, 1, 2, 3].map((number) => ({
      ...dinner,
      id: id("E", number),
    }));
    const [before, after] = [
      backup({ entries }),
      withFreshIds(backup({ entries })),
    ].map(({ groups }) => groups[0]);
    const cents = (group = before) =>
      group?.entries.map((entry) => {
        const { shares } = effect(entry);
        return [group.group.me, ...group.group.members].map(
          (member) => shares[member.id],
        );
      });
    expect(cents(after)).toEqual(cents(before));
    expect(cents()).toContainEqual([333, 334, 333]);
    expect(
      after?.entries.every(
        (entry, index) =>
          entry.id.slice(0, 10) === entries[index]?.id.slice(0, 10),
      ),
    ).toBe(true);
  });
});

/** A client that remembers what it was asked for and treats ids like the server. */
function fakeClient() {
  const calls: [string, ...unknown[]][] = [];
  const imported = new Set<string>();
  let group = null as Group | null;
  let rules: Rule[] = [];
  const bump = (change: Partial<Group>) =>
    (group = {
      ...(group as Group),
      ...change,
      version: (group?.version ?? 0) + 1,
    });
  const client = {
    async createGroup({ id: groupId, me, members, currency }: GroupInput) {
      calls.push(["createGroup", groupId]);
      group ??= {
        id: groupId,
        currency,
        version: 1,
        members: [me, ...members].map(
          (member) => ({ ...member, archived: false }) as Member,
        ),
      } as Group;
      return group;
    },
    async importEntries(groupId: string, entries: NewEntry[]) {
      calls.push(["importEntries", groupId, entries.length]);
      entries.forEach((entry) => imported.add(entry.id));
      return {};
    },
    async createRule(groupId: string, input: RuleInput) {
      calls.push(["createRule", groupId, input.id, input.from]);
      const known = rules.find((rule) => rule.id === input.id);
      if (known) return { rule: known, group };
      const rule = {
        ...input,
        version: 1,
        status: "active",
      } as unknown as Rule;
      rules.push(rule);
      return { rule, group: bump({}) };
    },
    async updateRule(groupId: string, ruleId: string, update: object) {
      calls.push(["updateRule", groupId, ruleId, update]);
      rules = rules.map((rule) =>
        rule.id === ruleId ? { ...rule, ...update } : rule,
      );
      return { rule: rules[0], group: bump({}) };
    },
    async removeMember(groupId: string, member: string) {
      calls.push(["removeMember", groupId, member]);
      return bump({
        members: (group as Group).members.map((spot) =>
          spot.id === member ? { ...spot, archived: true } : spot,
        ),
      });
    },
    async updateGroup(groupId: string, patch: { version: number }) {
      calls.push(["updateGroup", groupId, patch]);
      expect(patch.version).toBe(group?.version);
      return bump({});
    },
  };
  return { client: client as unknown as ApiClient, calls, imported };
}

describe("importBackup", () => {
  test("leaves out a group with too many people, restores the others and says so", async () => {
    const { client, calls } = fakeClient();
    const [flat] = backup().groups;
    const crowd = (count: number) =>
      Array.from({ length: count }, () => ({ id: ulid(), name: "Tom" }));
    const club = {
      ...flat!,
      group: { ...flat!.group, id: ulid(), members: crowd(50) },
    };
    const onProgress = vi.fn();
    const file = { ...backup(), groups: [club, flat!] };
    await expect(importBackup(client, file, onProgress)).rejects.toMatchObject({
      status: 409,
      code: "limit_reached",
      fields: [{ path: "groups.0", code: "members" }],
    });
    expect(calls[0]).toEqual(["createGroup", GROUP]);
    expect(calls).toHaveLength(5);
    expect(onProgress).toHaveBeenLastCalledWith(10, 10);
    club.group.members = crowd(49);
    const fits = { ...backup(), groups: [club] };
    await importBackup(fakeClient().client, fits, onProgress);
  });

  test("sends the oldest entries first", async () => {
    const { client, imported } = fakeClient();
    await importBackup(client, backup(), () => undefined);
    expect([...imported]).toEqual([payment.id, bill.id, dinner.id]);
  });

  test("makes the group, its entries and rules, then archives and sets the default split", async () => {
    const { client, calls } = fakeClient();
    const onProgress = vi.fn();
    await importBackup(client, backup(), onProgress);
    expect(calls).toEqual([
      ["createGroup", GROUP],
      ["importEntries", GROUP, 3],
      ["createRule", GROUP, rent.id, "2026-06-30"],
      ["removeMember", GROUP, CAT],
      [
        "updateGroup",
        GROUP,
        {
          version: 3,
          defaultSplit: { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } },
        },
      ],
    ]);
    expect(onProgress.mock.calls).toEqual([
      [3, 5],
      [4, 5],
      [5, 5],
    ]);
  });

  test("a batch goes again after a busy moment or a lost answer, but not when it is refused", async () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const { client } = fakeClient();
    const send = vi.spyOn(client, "importEntries");
    send.mockRejectedValueOnce(new ApiError(503, "busy"));
    send.mockRejectedValueOnce(new ApiError(0, "network"));
    await importBackup(client, backup(), () => undefined);
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[2]).toEqual(send.mock.calls[0]);

    send.mockClear().mockRejectedValueOnce(new ApiError(400, "invalid"));
    const refused = importBackup(client, backup(), () => undefined);
    await expect(refused).rejects.toMatchObject({ status: 400 });
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("a second run repeats nothing that would change something", async () => {
    const { client, calls } = fakeClient();
    const paused = backup({ rules: [{ ...rent, paused: true }] });
    await importBackup(client, paused, () => undefined);
    calls.length = 0;
    await importBackup(client, paused, () => undefined);
    expect(calls.map(([name]) => name)).toEqual([
      "createGroup",
      "importEntries",
      "createRule",
      "updateGroup",
    ]);
  });

  test("equal is the default already", async () => {
    const { client, calls } = fakeClient();
    await importBackup(
      client,
      backup({ defaultSplit: { mode: "equal" } }),
      () => undefined,
    );
    expect(calls.map(([name]) => name)).not.toContain("updateGroup");
  });

  test("a paused rule starts in two days and is paused at once", async () => {
    const { client, calls } = fakeClient();
    const rules = [
      { ...rent, from: "2026-05-31", paused: true },
      { ...rent, id: id("R", 2), from: "2026-07-31", paused: true },
    ];
    await importBackup(client, backup({ rules }), () => undefined);
    const { every, start, end, template } = rent;
    expect(calls.filter(([name]) => name.endsWith("Rule"))).toEqual([
      ["createRule", GROUP, id("R", 1), "2026-06-17"],
      [
        "updateRule",
        GROUP,
        id("R", 1),
        { version: 1, every, start, end, status: "paused", template },
      ],
      ["createRule", GROUP, id("R", 2), "2026-07-31"],
      [
        "updateRule",
        GROUP,
        id("R", 2),
        { version: 1, every, start, end, status: "paused", template },
      ],
    ]);
  });

  test("an old rule catches up on a year at most, and one that is over is left out", async () => {
    const { client, calls } = fakeClient();
    const old = { ...rent, start: "2020-01-31", from: undefined };
    const rules = [
      old,
      { ...old, id: id("R", 2), end: "2025-06-13" },
      { ...old, id: id("R", 3), end: "2025-06-14" },
    ];
    const onProgress = vi.fn();
    await importBackup(client, backup({ rules }), onProgress);
    expect(calls.filter(([name]) => name === "createRule")).toEqual([
      ["createRule", GROUP, id("R", 1), "2025-06-14"],
      ["createRule", GROUP, id("R", 3), "2025-06-14"],
    ]);
    expect(onProgress).toHaveBeenLastCalledWith(7, 7);
  });

  test("entries travel in groups of 50 and 400 kB at most", async () => {
    const { client, calls, imported } = fakeClient();
    const many = Array.from({ length: 120 }, () => ({ ...dinner, id: ulid() }));
    await importBackup(client, backup({ entries: many }), () => undefined);
    const sizes = () =>
      calls
        .filter(([name]) => name === "importEntries")
        .map(([, , size]) => size);
    expect(sizes()).toEqual([50, 50, 20]);
    expect(imported.size).toBe(120);
    calls.length = 0;
    const large = Array.from({ length: 10 }, () => ({
      ...dinner,
      id: ulid(),
      note: "ü".repeat(50_000),
    }));
    await importBackup(client, backup({ entries: large }), () => undefined);
    expect(sizes()).toEqual([3, 3, 3, 1]);
    calls.length = 0;
    await importBackup(client, backup({ entries: [] }), () => undefined);
    expect(sizes()).toEqual([]);
  });

  test("a refusal stops it", async () => {
    const { client } = fakeClient();
    client.importEntries = () => Promise.reject(new Error("offline"));
    await expect(
      importBackup(client, backup(), () => undefined),
    ).rejects.toThrow("offline");
  });
});
