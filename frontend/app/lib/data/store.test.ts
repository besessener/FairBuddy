import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ulid } from "../ulid";
import {
  Browser,
  change,
  entry,
  FakeServer,
  G,
  input,
  settle,
  type Tab,
} from "./fixtures.mjs";
import { stepOf } from "./queue";
import { ApiError } from "./retry";

let server: FakeServer;
let browser: Browser;
let count = 0;

beforeEach(async () => {
  server = new FakeServer();
  await server.fill();
  browser = new Browser(server, `test ${(count += 1)}`);
});
afterEach(async () => {
  for (const tab of [...browser.tabs]) await tab.close();
});

async function open(): Promise<Tab> {
  const tab = await browser.open();
  await tab.reader.home();
  tab.reader.open(G);
  await settle();
  return tab;
}

function create(title: string, more = {}) {
  return change({
    kind: "entry.create",
    groupId: G,
    entry: entry({ title, ...more }),
  });
}

const idOf = (mutation: ReturnType<typeof create>) =>
  mutation.kind === "entry.create" ? mutation.entry.id : "";

function update(entryId: string, version: number, more = {}) {
  return change({
    kind: "entry.update",
    groupId: G,
    entryId,
    update: { ...input(more), version },
  });
}

describe("adding an expense", () => {
  it("shows it at once, then sends and confirms it", async () => {
    const { store, titles } = await open();
    store.dispatch([create("Pizza")]);
    expect(titles()).toEqual(["Pizza"]);
    expect(store.getItems()).toMatchObject([
      { kind: "entry.create", state: "waiting", groupId: G },
    ]);
    await settle();
    expect(store.getItems()).toEqual([]);
    expect(titles()).toEqual(["Pizza"]);
    expect(await server.titles()).toEqual(["Pizza"]);
  });

  it("changes the balances the way the server does", async () => {
    const { store } = await open();
    store.dispatch([create("Pizza", { amount: 1000 })]);
    const balances = () =>
      store.get().groups[G]?.members.map(({ balance }) => balance);
    const shown = balances();
    await settle();
    expect(balances()).toEqual(shown);
    expect(shown?.reduce((all, each) => all + each, 0)).toBe(0);
  });

  it("sends it once although the answer got lost", async () => {
    const { store, titles } = await open();
    server.faults = ["lost"];
    store.dispatch([create("Pizza")]);
    await settle();
    expect(titles()).toEqual(["Pizza"]);
    expect(store.getItems()).toHaveLength(1);
    await store.flush(true);
    expect(await server.titles()).toEqual(["Pizza"]);
    expect(store.getItems()).toEqual([]);
    expect(titles()).toEqual(["Pizza"]);
  });

  it("keeps it over a reload while there is no connection", async () => {
    const first = await open();
    server.isDown = true;
    first.store.dispatch([create("Pizza"), create("Taxi")]);
    await settle();
    await first.close();

    const second = await browser.open();
    expect(second.titles()).toEqual(["Pizza", "Taxi"]);
    server.isDown = false;
    await second.store.flush(true);
    expect(await server.titles()).toEqual(["Pizza", "Taxi"]);
    expect(second.store.getItems()).toEqual([]);
  });

  it("does not lose it when the tab is closed right after the answer", async () => {
    const first = await open();
    first.store.dispatch([create("Pizza")]);
    await first.store.flush();
    await first.close();
    server.isDown = true;
    expect((await browser.open()).titles()).toEqual(["Pizza"]);
  });

  it("sends it again after a reload in the middle of sending", async () => {
    const first = await open();
    server.gate = new Promise(() => undefined);
    first.store.dispatch([create("Pizza")]);
    await settle();
    await first.close();
    server.gate = null;

    // The lock is free again once the browser has closed the tab.
    browser = new Browser(server, browser.disk);
    const second = await browser.open();
    expect(second.titles()).toEqual(["Pizza"]);
    await second.store.flush();
    expect(await server.titles()).toEqual(["Pizza"]);
  });

  it("shows it only once when a read brings it before the answer", async () => {
    const { store, reader, titles } = await open();
    server.faults = ["lost"];
    store.dispatch([create("Pizza")]);
    await settle();
    await reader.group(G, true);
    expect(titles()).toEqual(["Pizza"]);
    const sum = store.get().groups[G]?.members[0]?.balance;
    await store.flush(true);
    await settle();
    expect(store.get().groups[G]?.members[0]?.balance).toBe(sum);
    expect(store.get().groups[G]?.entryCount).toBe(1);
  });
});

describe("two tabs", () => {
  it("see each other's changes and send each one once", async () => {
    const [a, b] = [await open(), await open()];
    a.store.dispatch([create("Pizza")]);
    b.store.dispatch([create("Taxi")]);
    await settle(300);
    for (const { titles, store } of [a, b]) {
      expect(titles()).toEqual(["Pizza", "Taxi"]);
      expect(store.getItems()).toEqual([]);
    }
    expect(server.calls.filter((name) => name === "createEntry")).toHaveLength(
      2,
    );
    expect(await server.titles()).toEqual(["Pizza", "Taxi"]);
  });

  it("the other one sends what a closed tab has left behind", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const [a, b] = [await open(), await open()];
      server.isDown = true;
      a.store.dispatch([create("Pizza")]);
      await settle();
      expect(b.titles()).toEqual(["Pizza"]);
      await a.close();
      server.isDown = false;
      vi.advanceTimersByTime(30_000);
      await settle();
      expect(await server.titles()).toEqual(["Pizza"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("do not merge into a change the other one is sending", async () => {
    const [a, b] = [await open(), await open()];
    let answer = () => {};
    server.gate = new Promise((resolve) => (answer = resolve));
    const pizza = create("Pizza");
    a.store.dispatch([pizza]);
    await settle();
    b.store.dispatch([update(idOf(pizza), 1, { title: "Pasta" })]);
    await settle();
    expect(b.store.getItems()).toHaveLength(2);
    answer();
    server.gate = null;
    await settle(300);
    expect(await server.titles()).toEqual(["Pasta"]);
    expect(a.titles()).toEqual(["Pasta"]);
  });
});

describe("a refused change", () => {
  it("leaves the view, stays listed and does not stop the others", async () => {
    const { store, titles } = await open();
    server.faults = [new ApiError(422, "invalid")];
    store.dispatch([create("Bad"), create("Good")]);
    await settle();
    expect(titles()).toEqual(["Good"]);
    expect(await server.titles()).toEqual(["Good"]);
    expect(store.getItems()).toMatchObject([
      { kind: "entry.create", state: "failed", error: "invalid" },
    ]);
  });

  it("holds back what is about the same entry until it is sent again", async () => {
    const { store } = await open();
    server.faults = [new ApiError(422, "invalid")];
    const bad = create("Bad");
    store.dispatch([bad]);
    store.dispatch([
      change({ kind: "entry.confirm", groupId: G, entryId: idOf(bad) }),
    ]);
    await settle();
    expect(server.calls).not.toContain("confirmEntry");
    store.retry(bad.id);
    await settle();
    expect(await server.titles()).toEqual(["Bad"]);
    expect(server.calls).toContain("confirmEntry");
  });

  it("can be dropped, together with what needs it", async () => {
    const { store } = await open();
    server.faults = [new ApiError(422, "invalid")];
    const bad = create("Bad");
    store.dispatch([bad]);
    store.dispatch([
      change({ kind: "entry.confirm", groupId: G, entryId: idOf(bad) }),
    ]);
    await settle();
    store.discard(bad.id);
    await settle();
    expect(store.getItems()).toEqual([]);
    expect(await server.titles()).toEqual([]);
  });

  it("survives a reload", async () => {
    const first = await open();
    server.faults = [new ApiError(422, "invalid")];
    first.store.dispatch([create("Bad")]);
    await settle();
    await first.close();
    const second = await browser.open();
    expect(second.store.getItems()).toMatchObject([{ error: "invalid" }]);
  });
});

describe("a conflict", () => {
  async function conflict() {
    const tab = await open();
    const dinner = create("Dinner");
    tab.store.dispatch([dinner]);
    await settle();
    const id = idOf(dinner);
    await server.api.updateEntry(G, id, {
      ...input({ title: "Theirs", amount: 5000 }),
      version: 1,
    });
    tab.store.dispatch([update(id, 1, { title: "Mine" })]);
    await settle();
    return { ...tab, id };
  }

  it("keeps mine aside and shows what is stored", async () => {
    const { store, titles } = await conflict();
    expect(titles()).toEqual(["Theirs"]);
    expect(store.getItems()).toMatchObject([
      { error: "version_conflict", current: { title: "Theirs", version: 2 } },
    ]);
    expect(await server.titles()).toEqual(["Theirs"]);
  });

  it("sends mine on top of theirs when I want that", async () => {
    const { store, titles } = await conflict();
    store.keepMine(store.getItems()[0]?.id ?? "", ulid());
    expect(titles()).toEqual(["Mine"]);
    await settle();
    expect(await server.titles()).toEqual(["Mine"]);
    expect(store.getItems()).toEqual([]);
  });

  it("brings a deleted entry back before it is changed", async () => {
    const { store, id } = await open().then(async (tab) => {
      const dinner = create("Dinner");
      tab.store.dispatch([dinner]);
      await settle();
      return { ...tab, id: idOf(dinner) };
    });
    await server.api.deleteEntry(G, id, 1);
    store.dispatch([update(id, 1, { title: "Mine" })]);
    await settle();
    expect(store.getItems()).toMatchObject([{ error: "entry_deleted" }]);
    store.keepMine(store.getItems()[0]?.id ?? "", ulid());
    await settle();
    expect(await server.titles()).toEqual(["Mine"]);
    expect(store.getItems()).toEqual([]);
  });

  it("over group settings resolves itself", async () => {
    const { store } = await open();
    await server.api.updateGroup(G, { version: 1, emoji: "🍕" });
    store.dispatch([
      change({
        kind: "group.update",
        groupId: G,
        patch: { version: 1, name: "Porto" },
      }),
    ]);
    await settle();
    expect(store.get().groups[G]).toMatchObject({ name: "Porto", emoji: "🍕" });
    expect(store.getItems()).toEqual([]);
  });
});

describe("undo", () => {
  function step(tab: Tab, done: ReturnType<typeof create>) {
    const back = stepOf(tab.store.get(), done);
    if (!back) throw new Error("no way back");
    return back;
  }

  it("cancels what was not sent, without a request", async () => {
    const tab = await open();
    server.isDown = true;
    const other = create("Taxi");
    tab.store.dispatch([other]);
    await settle();
    // The first one waits after a failure, so this one was never sent.
    const pizza = create("Pizza");
    const steps = [step(tab, pizza)];
    tab.store.dispatch([pizza]);
    tab.store.undo(steps);
    expect(tab.titles()).toEqual(["Taxi"]);
    server.isDown = false;
    await tab.store.flush(true);
    expect(await server.titles()).toEqual(["Taxi"]);
    expect(server.calls).not.toContain("deleteEntry");
  });

  it("deletes an expense whose answer got lost, so that it cannot come back", async () => {
    const tab = await open();
    server.faults = ["lost"];
    const pizza = create("Pizza");
    const steps = [step(tab, pizza)];
    tab.store.dispatch([pizza]);
    await settle();
    tab.store.undo(steps);
    expect(tab.titles()).toEqual([]);
    await tab.store.flush(true);
    await settle();
    expect(await server.titles()).toEqual([]);
    expect(tab.titles()).toEqual([]);
  });

  it("brings a deleted expense back", async () => {
    const tab = await open();
    const pizza = create("Pizza");
    tab.store.dispatch([pizza]);
    await settle();
    const removal = change({
      kind: "entry.delete",
      groupId: G,
      entryId: idOf(pizza),
      version: 1,
    });
    const steps = [step(tab, removal)];
    tab.store.dispatch([removal]);
    await settle();
    expect(await server.titles()).toEqual([]);
    tab.store.undo(steps);
    expect(tab.titles()).toEqual(["Pizza"]);
    await settle();
    expect(await server.titles()).toEqual(["Pizza"]);
    expect(tab.store.getItems()).toEqual([]);
  });

  it("takes back only the last of two merged changes", async () => {
    const tab = await open();
    const pizza = create("Pizza");
    tab.store.dispatch([pizza]);
    await settle();
    server.isDown = true;
    tab.store.dispatch([create("Taxi")]);
    await settle();
    const first = update(idOf(pizza), 1, { title: "First" });
    tab.store.dispatch([first]);
    const second = update(idOf(pizza), 2, { title: "Second" });
    const steps = [step(tab, second)];
    tab.store.dispatch([second]);
    expect(tab.store.getItems()).toHaveLength(2);
    tab.store.undo(steps);
    expect(tab.titles()).toEqual(["First", "Taxi"]);
    server.isDown = false;
    await tab.store.flush(true);
    await settle();
    expect(await server.titles()).toEqual(["First", "Taxi"]);
    expect(tab.store.getItems()).toEqual([]);
  });
});

describe("waiting", () => {
  it("tries again by itself, later each time", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const { store } = await open();
      server.faults = ["down", "down"];
      store.dispatch([create("Pizza")]);
      await settle();
      vi.advanceTimersByTime(499);
      await settle();
      expect(server.faults).toHaveLength(1);
      vi.advanceTimersByTime(1);
      await settle();
      expect(server.faults).toHaveLength(0);
      vi.advanceTimersByTime(999);
      await settle();
      expect(await server.titles()).toEqual([]);
      vi.advanceTimersByTime(1);
      await settle();
      expect(await server.titles()).toEqual(["Pizza"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("obeys Retry-After", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
    try {
      const { store } = await open();
      server.faults = [new ApiError(503, "busy", { retryAfterMs: 7000 })];
      store.dispatch([create("Pizza")]);
      await settle();
      vi.advanceTimersByTime(6999);
      await settle();
      expect(await server.titles()).toEqual([]);
      vi.advanceTimersByTime(1);
      await settle();
      expect(await server.titles()).toEqual(["Pizza"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops when signed out and goes on after signing in again", async () => {
    const { store, titles } = await open();
    server.faults = [new ApiError(401, "unauthorized")];
    store.dispatch([create("Pizza"), create("Taxi")]);
    await settle();
    await store.flush(true);
    expect(titles()).toEqual(["Pizza", "Taxi"]);
    expect(await server.titles()).toEqual([]);
    await expect(store.settled(G)).rejects.toMatchObject({ status: 401 });
    store.resume();
    await settle();
    expect(await server.titles()).toEqual(["Pizza", "Taxi"]);
  });

  it("sends nothing more when the account is gone", async () => {
    const { store } = await open();
    server.faults = [new ApiError(410, "account_deleted")];
    store.dispatch([create("Pizza"), create("Taxi")]);
    await settle();
    await store.flush(true);
    expect(await server.titles()).toEqual([]);
  });

  it("rejects a call that relies on something unsent", async () => {
    const { store } = await open();
    await expect(store.settled(G)).resolves.toBeUndefined();
    server.isDown = true;
    store.dispatch([create("Pizza")]);
    await settle();
    await expect(store.settled(G)).rejects.toMatchObject({ code: "network" });
    await expect(store.settled()).rejects.toMatchObject({ code: "network" });
    await expect(
      store.settled("01JGGR0VP00000000000000002"),
    ).resolves.toBeUndefined();
  });
});
