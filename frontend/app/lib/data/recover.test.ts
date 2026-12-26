import "fake-indexeddb/auto";

import { beforeEach, describe, expect, it } from "vitest";

import { memoryDatabase } from "./database";
import {
  Browser,
  change,
  type End,
  entry,
  FakeServer,
  type FakeStorage,
  G,
  input,
  settle,
  type Tab,
} from "./fixtures.mjs";
import { stepOf } from "./queue";
import { ApiError } from "./retry";
import { ulid } from "../ulid";

// A page can be gone at any moment after it has shown a change: reloaded, closed or crashed. Then nothing of it runs
// any more, and what the database had not finished is not saved.

let server: FakeServer;
let browser: Browser;
let storage: FakeStorage;
let count = 0;

beforeEach(async () => {
  server = new FakeServer();
  await server.fill();
  browser = new Browser(server, `recover ${(count += 1)}`);
  ({ storage } = browser);
  // Somebody was here before, so the group is known without a connection too.
  await (await visit()).close();
});

async function visit(isOnDisk = true): Promise<Tab> {
  const tab = await browser.open(isOnDisk ? undefined : memoryDatabase());
  await tab.reader.home(true);
  tab.reader.open(G);
  await settle();
  return tab;
}

const create = (title: string) =>
  change({ kind: "entry.create", groupId: G, entry: entry({ title }) });
function update(tab: Tab, title: string) {
  const [held] = Object.values(tab.store.get().entries[G] ?? {});
  const { id = "", version = 0 } = held ?? {};
  return change({
    kind: "entry.update",
    groupId: G,
    entryId: id,
    update: { ...input({ title }), version },
  });
}
const waiting = ({ store }: Tab) =>
  store.getItems().map(({ kind, state }) => `${kind} ${state}`);

describe.each<End>(["unsaved", "unnoticed"])(
  "a page of an account that ends while a change is %s",
  (how) => {
    it("leaves a new expense to the next page, once", async () => {
      server.isDown = true;
      const first = await visit();
      first.store.dispatch([create("Pizza"), create("Taxi")]);
      expect(first.titles()).toEqual(["Pizza", "Taxi"]);
      await first.vanish(how);

      const second = await visit();
      expect(second.titles()).toEqual(["Pizza", "Taxi"]);
      expect(waiting(second)).toEqual([
        "entry.create waiting",
        "entry.create waiting",
      ]);
      expect(storage.items.size).toBe(0);
      server.isDown = false;
      await second.store.flush(true);
      expect(await server.titles()).toEqual(["Pizza", "Taxi"]);
    });

    it("leaves several changes in a row in their order", async () => {
      server.isDown = true;
      const first = await visit();
      first.store.dispatch([create("Pizza")]);
      first.store.dispatch([update(first, "Pasta")]);
      first.store.dispatch([create("Taxi")]);
      await first.vanish(how);
      const second = await visit();
      expect(second.titles()).toEqual(["Pasta", "Taxi"]);
      server.isDown = false;
      await second.store.flush(true);
      expect(await server.titles()).toEqual(["Pasta", "Taxi"]);
    });

    it("leaves changes of what is stored, and undo", async () => {
      await server.api.createEntry(G, entry({ title: "Old" }));
      const first = await visit();
      expect(first.titles()).toEqual(["Old"]);
      const done = update(first, "New");
      const step = stepOf(first.store.get(), done)!;
      first.store.dispatch([done]);
      await first.vanish(how);

      const second = await visit();
      await second.store.flush(true);
      expect(await server.titles()).toEqual(["New"]);
      second.store.undo([step]);
      expect(second.titles()).toEqual(["Old"]);
      await second.vanish(how);

      const third = await visit();
      expect(third.titles()).toEqual(["Old"]);
      await third.store.flush(true);
      expect(await server.titles()).toEqual(["Old"]);
      expect(third.store.getItems()).toEqual([]);
    });

    it("leaves what somebody has decided about a refused change", async () => {
      server.faults = [new ApiError(422, "invalid")];
      const first = await visit();
      first.store.dispatch([create("Bad")]);
      await settle();
      expect(waiting(first)).toEqual(["entry.create failed"]);
      first.store.discard(first.store.getItems()[0]?.id ?? "");
      await first.vanish(how);
      expect(waiting(await visit())).toEqual([]);
    });
  },
);

describe("the journal of an account", () => {
  it("is empty again once everything is saved, sent or not", async () => {
    server.isDown = true;
    const { store } = await visit();
    store.dispatch([create("Pizza")]);
    expect(storage.items.size).toBe(1);
    expect(store.isSafe).toBe(true);
    await settle();
    expect(store.getItems()).toHaveLength(1);
    expect(storage.items.size).toBe(0);
  });

  it("brings nothing back that has changed since it was saved", async () => {
    const first = await visit();
    first.store.dispatch([create("Pizza")]);
    await first.vanish("unnoticed");
    const left = new Map(storage.items);
    expect(left.size).toBe(1);

    const second = await visit();
    await second.store.flush(true);
    second.store.dispatch([update(second, "Pasta")]);
    await settle();
    await second.close();

    // The first page was still being closed when it wrote this.
    storage.items = left;
    const third = await visit();
    await third.store.flush(true);
    await settle();
    expect(third.store.getItems()).toEqual([]);
    expect(await server.titles()).toEqual(["Pasta"]);
    expect(storage.items.size).toBe(0);
  });

  it("is finished only once when two pages find it", async () => {
    server.isDown = true;
    const [a, b, first] = [await visit(), await visit(), await visit()];
    first.store.dispatch([create("Pizza"), create("Taxi")]);
    await first.vanish();
    await Promise.all([a.store.recover(), b.store.recover()]);
    await Promise.all([a.store.sync(), b.store.sync()]);
    for (const tab of [a, b]) {
      expect(tab.titles()).toEqual(["Pizza", "Taxi"]);
      expect(tab.store.getItems()).toHaveLength(2);
    }
    expect(storage.items.size).toBe(0);
  });

  it("does no harm when the page it belongs to is still there", async () => {
    server.isDown = true;
    const [a, b] = [await visit(), await visit()];
    a.store.dispatch([create("Pizza")]);
    await b.store.recover();
    await settle();
    await a.store.sync();
    for (const tab of [a, b]) expect(tab.store.getItems()).toHaveLength(1);
    expect(storage.items.size).toBe(0);
  });

  it("drops what it does not understand and goes on with the rest", async () => {
    server.isDown = true;
    const first = await visit();
    first.store.dispatch([create("Pizza")]);
    await first.vanish();
    storage.items.set("journal:0", '["paint",["blue"]]');
    storage.items.set("journal:1", '["undo",5]');
    storage.items.set("journal:2", "{half");
    const second = await visit();
    expect(second.titles()).toEqual(["Pizza"]);
    expect(storage.items.size).toBe(0);
  });

  it("takes nothing any more from a page that has stopped", async () => {
    const tab = await visit(false);
    tab.store.close();
    tab.store.dispatch([create("Pizza")]);
    await settle();
    expect(storage.items.size).toBe(0);
  });

  it("does not remember every edit for ever", async () => {
    const { store } = await visit();
    for (let i = 0; i < 105; i++) store.retry(ulid());
    expect(store.getStored().edits).toEqual([]);
    for (let i = 0; i < 105; i++) store.dispatch([create(String(i))]);
    expect(store.getStored().edits).toHaveLength(100);
    expect([...storage.items.keys()].at(-1)).toBe(
      `journal:${store.getStored().edits.at(-1)}`,
    );
  });

  it("says when a change is not safe yet", async () => {
    server.isDown = true;
    const { store } = await visit();
    storage.items.set = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    store.dispatch([create("Pizza")]);
    expect(store.isSafe).toBe(false);
    await settle();
    expect(store.isSafe).toBe(true);
  });
});

describe("a page that has its queue in memory only", () => {
  it("leaves it to the next one until it is sent", async () => {
    const first = await visit(false);
    const seen = [first.store.isSafe];
    first.store.subscribe(() => seen.push(first.store.isSafe));
    first.store.dispatch([create("Pizza")]);
    first.store.dispatch([create("Taxi")]);
    first.store.dispatch([update(first, "Pasta")]);
    await first.vanish();
    expect(seen).not.toContain(false);
    expect(await server.titles()).toEqual([]);

    const second = await visit(false);
    await second.store.flush(true);
    await settle();
    expect(second.titles()).toEqual(await server.titles());
    expect(second.titles()).toHaveLength(2);
    expect(second.titles()).toContain("Pasta");
    expect(storage.items.size).toBe(0);
  });

  it("sends once what had arrived without an answer", async () => {
    const first = await visit(false);
    server.faults = ["lost"];
    first.store.dispatch([create("Pizza")]);
    await settle();
    await first.vanish();
    const second = await visit(false);
    await second.store.flush(true);
    expect(await server.titles()).toEqual(["Pizza"]);
    expect(storage.items.size).toBe(0);
  });

  it("keeps the order, and what was refused", async () => {
    server.isDown = true;
    const first = await visit(false);
    const titles = ["C", "A", "B"];
    titles.forEach((title) => first.store.dispatch([create(title)]));
    await settle();
    server.isDown = false;
    server.faults = [new ApiError(422, "invalid")];
    await first.store.flush(true);
    first.store.dispatch([create("D")]);
    await first.vanish();
    const second = await visit(false);
    const [refused] = second.store.getItems();
    expect(refused).toMatchObject({
      state: "failed",
      error: "invalid",
      mutation: { entry: { title: "C" } },
    });
    second.store.discard(refused?.id ?? "");
    await settle();
    expect(storage.items.size).toBe(0);
    expect(await server.titles()).toEqual(["A", "B", "D"]);
  });

  it("hands over to a page that can save again", async () => {
    server.isDown = true;
    const first = await visit(false);
    first.store.dispatch([create("Pizza")]);
    first.store.dispatch([create("Taxi")]);
    await settle();
    await first.vanish();
    expect(storage.items.size).toBe(2);
    const second = await visit();
    expect(second.titles()).toEqual(["Pizza", "Taxi"]);
    expect(
      second.store.getStored().queue.map(({ position }) => position),
    ).toEqual([1, 2]);
    expect(storage.items.size).toBe(0);
  });

  it("replaces what the disk had before it broke", async () => {
    server.isDown = true;
    const first = await visit();
    first.store.dispatch([create("Pizza")]);
    await settle();
    first.breakDisk();
    first.store.dispatch([update(first, "Pasta")]);
    await settle();
    expect(first.store.data.kind).toBe("memory");
    expect(first.store.isSafe).toBe(true);
    await first.vanish();
    const second = await visit();
    expect(second.titles()).toEqual(["Pasta"]);
    expect(waiting(second)).toEqual([
      "entry.create waiting",
      "entry.update waiting",
    ]);
    expect(storage.items.size).toBe(0);
  });

  it("brings an entry back before it is changed", async () => {
    const dinner = entry({ title: "Dinner" });
    await server.api.createEntry(G, dinner);
    const first = await visit(false);
    await server.api.deleteEntry(G, dinner.id, 1);
    first.store.dispatch([update(first, "Mine")]);
    await settle();
    const [refused] = first.store.getItems();
    expect(refused).toMatchObject({ error: "entry_deleted" });
    first.store.keepMine(refused?.id ?? "", ulid());
    await first.vanish();
    const second = await visit(false);
    await second.store.flush(true);
    expect(await server.titles()).toEqual(["Mine"]);
    expect(second.store.getItems()).toEqual([]);
  });
});
