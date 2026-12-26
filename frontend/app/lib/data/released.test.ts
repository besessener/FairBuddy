import "fake-indexeddb/auto";

import { expect, it } from "vitest";

import { openDatabase } from "./database";
import { Browser, entry, FakeServer, G, settle } from "./fixtures.mjs";
import released from "./released.v1.json";
import { createTrialApi } from "./trial";

/**
 * What the first release has made on devices. Such a database is opened with the code of today: a trial exists only
 * there. These lists and `released.v1.json` never change. A new version gets its own beside them.
 */
const STORES = [
  "kv",
  "groups",
  "entries",
  "queue",
  "images",
  "drafts",
  "trash",
  "rules",
  "activity",
  "payment",
];

function raw(name: string, version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () =>
      STORES.forEach((store) => request.result.createObjectStore(store));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** As the first release has left it. */
async function leave(name: keyof typeof released): Promise<void> {
  const database = await raw(name, 1);
  const transaction = database.transaction(STORES, "readwrite");
  for (const [store, rows] of Object.entries(released[name])) {
    for (const [key, value] of rows) {
      transaction.objectStore(store).put(value, key as IDBValidKey);
    }
  }
  await new Promise((resolve) => (transaction.oncomplete = resolve));
  database.close();
}

async function storesOf(name: string): Promise<string[]> {
  (await openDatabase(name)).close();
  const database = await raw(name);
  const stores = [...database.objectStoreNames];
  database.close();
  return stores;
}

it("has every store on a device with an old database, too", async () => {
  (await raw("old", 1)).close();
  // Red after adding a store: raise the version in `database.ts` as well.
  expect(await storesOf("old")).toEqual(await storesOf("new"));
});

it("goes on with a trial of the first release", async () => {
  await leave("trial");
  const titles = async () => {
    const database = await openDatabase("trial");
    const api = createTrialApi(database);
    const { groups } = await api.getHome();
    expect(groups.map(({ name }) => name)).toEqual(["Lisbon"]);
    const { items } = await api.listEntries(G, {});
    return { api, database, titles: items.map(({ title }) => title).sort() };
  };
  const first = await titles();
  expect(first.titles).toEqual(["Pizza"]);
  await first.api.createEntry(G, entry({ title: "Boat" }));
  first.database.close();
  const second = await titles();
  expect(second.titles).toEqual(["Boat", "Pizza"]);
  second.database.close();
});

it("goes on with an account of the first release, and sends what waited", async () => {
  await leave("cloud");
  const server = new FakeServer();
  await server.fill();
  server.isDown = true;
  const browser = new Browser(server, "cloud");
  const first = await browser.open();
  expect(first.titles()).toEqual(["Pizza", "Taxi"]);
  first.store.dispatch([
    {
      id: "01MA9E9N80YQ6WK54WYVJ9MWG9",
      kind: "entry.create",
      scope: G,
      groupId: G,
      entry: entry({ title: "Boat" }),
    },
  ]);
  await settle();
  await first.close();

  const second = await browser.open();
  expect(second.titles()).toEqual(["Boat", "Pizza", "Taxi"]);
  server.isDown = false;
  await second.store.flush(true);
  expect(await server.titles()).toEqual(["Boat", "Taxi"]);
  await second.close();
});
