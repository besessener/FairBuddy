import "fake-indexeddb/auto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { GroupView } from "../client";
import {
  BEN,
  Browser,
  change,
  entry,
  FakeServer,
  G,
  groupInput,
  settle,
  type Tab,
} from "./fixtures.mjs";
import { ApiError } from "./retry";

const H = "01JGGR0VP00000000000000002";
let server: FakeServer;
let browser: Browser;
let now: number;
let number = 0;

beforeEach(async () => {
  now = Date.now();
  server = new FakeServer();
  await server.fill([entry({ title: "Pizza" })]);
  browser = new Browser(server, `reader ${(number += 1)}`, () => now);
});
afterEach(async () => {
  vi.useRealTimers();
  for (const tab of [...browser.tabs]) await tab.close();
});

async function open(): Promise<Tab> {
  const tab = await browser.open();
  await tab.reader.home();
  tab.reader.open(G);
  await settle();
  server.calls.length = 0;
  return tab;
}
const reads = (name: string) =>
  server.calls.filter((call) => call === name).length;

describe("home", () => {
  it("brings all groups, and removes those that are gone", async () => {
    const { store, reader } = await open();
    expect(store.getStored().hasHome).toBe(true);
    await server.api.createGroup(groupInput({ id: H, name: "Flat" }));
    await server.api.deleteGroup(G, 1);
    await reader.home(true);
    const { groups, entries, deletedGroups } = store.get();
    expect(Object.keys(groups)).toEqual([H]);
    expect(entries).not.toHaveProperty(G);
    expect(deletedGroups.map(({ id }) => id)).toEqual([G]);
  });

  it("is read again after thirty seconds only", async () => {
    const { reader } = await open();
    now += 29_999;
    await reader.home();
    expect(reads("getHome")).toBe(0);
    now += 1;
    await reader.home();
    expect(reads("getHome")).toBe(1);
    await reader.home(true);
    expect(reads("getHome")).toBe(2);
  });

  it("does not remove a group that was made while it was read", async () => {
    const tab = await open();
    const getHome = server.api.getHome.bind(server.api);
    vi.spyOn(server.api, "getHome").mockImplementation(async () => {
      const home = await getHome();
      // Always too old, however often it is asked.
      tab.store.writes += 1;
      return { ...home, groups: [] };
    });
    await tab.reader.home(true);
    expect(tab.store.get().groups).toHaveProperty(G);
    expect(server.api.getHome).toHaveBeenCalledTimes(3);
  });

  it("joins a read that is under way, unless something was sent since", async () => {
    const { reader } = await open();
    now += 60_000;
    await Promise.all([reader.home(), reader.home()]);
    expect(reads("getHome")).toBe(1);
    now += 60_000;
    await Promise.all([reader.home(), reader.home(true)]);
    expect(reads("getHome")).toBe(3);
  });

  it("keeps what is shown when it fails", async () => {
    const { store, reader } = await open();
    expect(reader.error("home")).toBeNull();
    server.isDown = true;
    await reader.home(true);
    expect(reader.error("home")).toMatchObject({ code: "network" });
    expect(store.get().groups).toHaveProperty(G);
    server.isDown = false;
    await reader.home();
    expect(reader.error("home")).toBeNull();
  });
});

describe("a group", () => {
  it("is read page by page the first time, then only what changed", async () => {
    const many = Array.from({ length: 50 }, (_, index) =>
      entry({ title: `n${index}` }),
    );
    for (let part = 0; part < 9; part++) {
      const batch = many.map((each) => ({
        ...each,
        ...entry({ title: `${part} ${each.title}` }),
      }));
      await server.api.importEntries(G, batch);
    }
    const tab = await open();
    await vi.waitFor(() => expect(tab.titles()).toHaveLength(451));
    await settle();
    server.calls.length = 0;
    await server.api.createEntry(G, entry({ title: "New" }));
    await tab.reader.group(G, true);
    expect(tab.titles()).toHaveLength(452);
    expect(server.calls).toEqual(["getGroup"]);
  });

  it("learns what others changed and deleted", async () => {
    const tab = await open();
    const { items } = await server.api.listEntries(G, {});
    await server.api.createEntry(G, entry({ title: "Taxi" }));
    await server.api.deleteEntry(G, items[0]!.id, 1);
    await tab.reader.group(G, true);
    expect(tab.titles()).toEqual(["Taxi"]);
    expect(tab.store.get().groups[G]).toMatchObject({ entryCount: 1 });
  });

  it("is read again from the start after too many changes", async () => {
    const tab = await open();
    const { items } = await server.api.listEntries(G, {});
    await server.api.deleteEntry(G, items[0]!.id, 1);
    await server.api.importEntries(G, [entry({ title: "A" })]);
    await tab.reader.group(G, true);
    expect(tab.titles()).toEqual(["A"]);
    expect(reads("getGroup")).toBe(2);
  });

  it("is read at once when home knows something newer", async () => {
    const tab = await open();
    await server.api.createEntry(G, entry({ title: "Taxi" }));
    await tab.reader.group(G);
    expect(tab.titles()).toEqual(["Pizza"]);
    await tab.reader.home(true);
    await tab.reader.group(G);
    expect(tab.titles()).toEqual(["Pizza", "Taxi"]);
  });

  it("is not read twice when all is read while it is on its way", async () => {
    const { reader } = await open();
    await server.api.createEntry(G, entry({ title: "Rent" }));
    await reader.home(true);
    server.calls.length = 0;
    await Promise.all([reader.group(G), reader.all()]);
    expect(reads("getGroup")).toBe(1);
  });

  it("is read again when home learns of something newer on the way", async () => {
    const { reader, store } = await open();
    await server.api.createEntry(G, entry({ title: "Rent" }));
    const getGroup = server.api.getGroup.bind(server.api);
    vi.spyOn(server.api, "getGroup").mockImplementationOnce(async (...args) => {
      const old = await getGroup(...args);
      await server.api.createEntry(G, entry({ title: "Gas" }));
      await reader.home(true);
      void reader.all();
      return old;
    });
    await reader.group(G, true);
    await settle();
    const titles = Object.values(store.get().entries[G]!).map(
      ({ title }) => title,
    );
    expect(titles.sort()).toEqual(["Gas", "Pizza", "Rent"]);
  });

  it("disappears when I am no longer in it", async () => {
    const tab = await open();
    await server.api.deleteGroup(G, 1);
    await tab.reader.group(G, true);
    expect(tab.store.get().groups).toEqual({});
    expect(tab.reader.error(G)).toMatchObject({ status: 404 });
  });

  it("that is not sent yet is not asked for", async () => {
    const tab = await open();
    server.isDown = true;
    const group = groupInput({ id: H });
    tab.store.dispatch([change({ kind: "group.create", group })]);
    await settle();
    server.isDown = false;
    server.calls.length = 0;
    await tab.reader.group(H, true);
    expect(reads("getGroup")).toBe(0);
    expect(tab.reader.error(H)).toBeNull();
    expect(tab.store.get().groups).toHaveProperty(H);
  });

  it("is looked at once more when the index lags behind", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const list = server.api.getGroup.bind(server.api);
    const spy = vi
      .spyOn(server.api, "getGroup")
      .mockImplementationOnce(async (...args) => {
        const view = (await list(...args)) as GroupView;
        return { ...view, page: { items: [], next: null } };
      });
    const tab = await browser.open();
    await tab.reader.home();
    tab.reader.open(G);
    await settle();
    expect(tab.titles()).toEqual([]);
    await vi.advanceTimersByTimeAsync(1999);
    expect(spy).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    await settle();
    expect(tab.titles()).toEqual(["Pizza"]);
  });

  it("keeps my new expense while the index lags behind", async () => {
    const tab = await open();
    const list = server.api.getGroup.bind(server.api);
    vi.spyOn(server.api, "getGroup").mockImplementation(
      async (group, query, signal) => {
        const view = (await list(group, { entries: 200 }, signal)) as GroupView;
        if (query?.since) return { ...view, page: null, changes: null };
        const items = view.page!.items.filter(({ title }) => title !== "Me");
        return { ...view, page: { items, next: null } };
      },
    );
    tab.store.dispatch([
      change({
        kind: "entry.create",
        groupId: G,
        entry: entry({ title: "Me" }),
      }),
    ]);
    await settle(60);
    expect(server.calls).toContain("getGroup");
    expect(tab.store.getItems()).toEqual([]);
    expect(tab.titles()).toEqual(["Me", "Pizza"]);
  });

  it("is told to be seen while it is open", async () => {
    const tab = await open();
    const link = vi.spyOn(server.api, "updateGroupLink");
    const real = server.api.getGroup.bind(server.api);
    vi.spyOn(server.api, "getGroup").mockImplementation(async (...args) => {
      const view = await real(...args);
      return view && { ...view, group: { ...view.group, unread: 2 } };
    });
    await server.api.renameMember(G, BEN, "Benni");
    await tab.reader.group(G, true);
    await settle();
    expect(link).toHaveBeenCalledWith(G, { seen: 3 });
  });
});

describe("what is open", () => {
  it("is counted, and read together with home", async () => {
    const tab = await browser.open();
    const [first, second] = [tab.reader.open(G), tab.reader.open(G)];
    await settle();
    first();
    expect(tab.reader.isOpen(G)).toBe(true);
    server.calls.length = 0;
    await tab.reader.all(true);
    expect(server.calls.sort()).toEqual(["getGroup", "getHome"]);
    second();
    expect(tab.reader.isOpen(G)).toBe(false);
    server.calls.length = 0;
    await tab.reader.all(true);
    expect(server.calls).toEqual(["getHome"]);
  });

  it("is what a write makes read again", async () => {
    const tab = await open();
    await tab.reader.after([G]);
    expect(server.calls).toEqual(["getGroup"]);
    server.calls.length = 0;
    await tab.reader.after(["me", H]);
    expect(server.calls).toEqual(["getHome"]);
  });

  it("is given up when the tab changes to somebody else", async () => {
    const tab = await open();
    vi.spyOn(server.api, "getHome").mockImplementation(
      async (signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(signal.reason));
        }),
    );
    const reading = tab.reader.home(true);
    tab.reader.close();
    await reading;
    expect(tab.reader.error("home")).toBeNull();
  });

  it("treats a surprise as a failure of the server", async () => {
    const tab = await open();
    vi.spyOn(server.api, "getHome").mockRejectedValue(new TypeError("bug"));
    await tab.reader.home(true);
    expect(tab.reader.error("home")).toBeInstanceOf(ApiError);
    expect(tab.reader.error("home")).toMatchObject({ status: 500 });
  });
});
