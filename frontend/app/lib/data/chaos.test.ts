import "fake-indexeddb/auto";
import * as fc from "fast-check";
import { expect, it } from "vitest";
import type { EntryId, Mutation } from "../client";
import { type Step, stepOf } from "./queue";
import {
  Browser,
  change,
  type End,
  entry,
  FakeServer,
  G,
  input,
  settle,
  type Tab,
} from "./fixtures.mjs";
import { ApiError } from "./retry";

// Whatever happens to the connection, the tabs and the order of things: in the end the server has every expense
// exactly once, as its author left it.

type Action =
  | { do: "create" | "update" | "delete" | "undo" | "reload"; tab: 0 | 1 }
  | { do: "vanish"; tab: 0 | 1; how: End }
  | { do: "fail"; how: "down" | "lost" | "busy" | "broken" }
  | { do: "flush"; tab: 0 | 1 }
  | { do: "wait"; rounds: number };

const tab = fc.constantFrom(0 as const, 1 as const);
const action: fc.Arbitrary<Action> = fc.oneof(
  { weight: 5, arbitrary: fc.record({ do: fc.constant("create"), tab }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant("update"), tab }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant("delete"), tab }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant("undo"), tab }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant("reload"), tab }) },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constant("vanish"),
      tab,
      how: fc.constantFrom("unsaved", "unnoticed"),
    }),
  },
  { weight: 3, arbitrary: fc.record({ do: fc.constant("flush"), tab }) },
  {
    weight: 5,
    arbitrary: fc.record({
      do: fc.constant("fail"),
      how: fc.constantFrom("down", "lost", "busy", "broken"),
    }),
  },
  {
    weight: 5,
    arbitrary: fc.record({
      do: fc.constant("wait"),
      rounds: fc.integer({ min: 0, max: 12 }),
    }),
  },
) as fc.Arbitrary<Action>;

let run = 0;

async function play(actions: Action[]): Promise<void> {
  run += 1;
  const server = new FakeServer();
  await server.fill();
  const browser = new Browser(server, `chaos ${run}`);
  const open = async () => {
    const opened = await browser.open();
    await opened.reader.home(true);
    opened.reader.open(G);
    return opened;
  };
  const tabs: [Tab, Tab] = [await open(), await open()];
  await settle(20);

  /** What each tab believes its own expenses to be. */
  const own: [Map<EntryId, string>, Map<EntryId, string>] = [
    new Map(),
    new Map(),
  ];
  const last: ({ step: Step; before: [EntryId, string | null] } | null)[] = [
    null,
    null,
  ];
  let number = 0;

  const dispatch = (at: 0 | 1, done: Mutation, id: EntryId) => {
    const { store } = tabs[at];
    const step = stepOf(store.get(), done);
    const before: [EntryId, string | null] = [id, own[at].get(id) ?? null];
    last[at] = step && { step, before };
    store.dispatch([done]);
  };
  const pick = (at: 0 | 1) => {
    const ids = [...own[at].keys()];
    const id = ids[number % ids.length];
    const held = id && tabs[at].store.get().entries[G]?.[id];
    return held ? { id, version: held.version } : null;
  };

  for (const next of actions) {
    number += 1;
    const title = `#${number}`;
    switch (next.do) {
      case "create": {
        const made = entry({ title, amount: 100 * number });
        const { tab: at } = next;
        dispatch(
          at,
          change({ kind: "entry.create", groupId: G, entry: made }),
          made.id,
        );
        own[at].set(made.id, title);
        break;
      }
      case "update": {
        const held = pick(next.tab);
        if (!held) break;
        const { id, version } = held;
        const update = { ...input({ title, amount: 7 * number }), version };
        dispatch(
          next.tab,
          change({ kind: "entry.update", groupId: G, entryId: id, update }),
          id,
        );
        own[next.tab].set(id, title);
        break;
      }
      case "delete": {
        const held = pick(next.tab);
        if (!held) break;
        const { id, version } = held;
        dispatch(
          next.tab,
          change({ kind: "entry.delete", groupId: G, entryId: id, version }),
          id,
        );
        own[next.tab].delete(id);
        break;
      }
      case "undo": {
        const undo = last[next.tab];
        if (!undo) break;
        const [id, before] = undo.before;
        tabs[next.tab].store.undo([undo.step]);
        if (before === null) own[next.tab].delete(id);
        else own[next.tab].set(id, before);
        last[next.tab] = null;
        break;
      }
      case "reload":
        await tabs[next.tab].close();
        tabs[next.tab] = await open();
        last[next.tab] = null;
        break;
      case "vanish":
        await tabs[next.tab].vanish(next.how);
        tabs[next.tab] = await open();
        last[next.tab] = null;
        break;
      case "fail":
        server.faults.push(
          next.how === "busy"
            ? new ApiError(503, "busy")
            : next.how === "broken"
              ? new ApiError(500, "internal")
              : next.how,
        );
        break;
      case "flush":
        void tabs[next.tab].store.flush(true);
        break;
      case "wait":
        await settle(next.rounds);
    }
  }

  server.faults = [];
  for (let round = 0; round < 40; round++) {
    await tabs[0].store.flush(true);
    await tabs[1].store.flush(true);
    await settle(30);
    const isDone = tabs.every(({ store }) => store.getItems().length === 0);
    if (isDone) break;
  }
  const expected = [...own[0].values(), ...own[1].values()].sort();
  const { group } = (await server.api.getGroup(G)) ?? {};
  expect(await server.titles()).toEqual(expected);
  for (const { store, reader, titles } of tabs) {
    expect(store.getItems()).toEqual([]);
    await reader.group(G, true);
    expect(titles()).toEqual(expected);
    const { members, entryCount, revision } = store.get().groups[G] ?? {};
    expect(entryCount).toBe(expected.length);
    expect(revision).toBe(group?.revision);
    expect(members).toEqual(group?.members);
  }
  expect(browser.storage.items.size).toBe(0);
  for (const { close } of [...tabs]) await close();
}

it("never loses or doubles an expense", async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(action, { minLength: 5, maxLength: 40 }), play),
    { numRuns: Number(process.env.CHAOS_RUNS ?? 25) },
  );
}, 600_000);
