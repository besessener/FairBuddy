import "fake-indexeddb/auto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  copyDatabase,
  type Database,
  deleteDatabase,
  memoryDatabase,
  openDatabase,
  resilient,
  StorageError,
} from "./database";
import { handOver } from "./persist";
import { ApiError } from "./retry";

let count = 0;
const nextName = () => `database ${(count += 1)}`;
const opened: Database[] = [];

afterEach(() => {
  vi.restoreAllMocks();
  opened.splice(0).forEach((database) => database.close());
});

const kinds: [string, () => Promise<Database>][] = [
  ["on disk", () => openDatabase(nextName())],
  ["in memory", async () => memoryDatabase()],
];

const read = (database: Database, key: string) =>
  database.transact(["kv"], (transaction) => transaction.get("kv", key));
const write = (database: Database, key: string, value: unknown) =>
  database.transact(["kv"], async (transaction) =>
    transaction.put("kv", key, value),
  );

describe.each(kinds)("a database %s", (_name, open) => {
  it("gives back what was put, by key or by group", async () => {
    const database = await open();
    opened.push(database);
    await database.transact(["entries", "kv"], async (transaction) => {
      transaction.put("entries", ["G2", "a"], "2a");
      transaction.put("entries", ["G1", "b"], "1b");
      transaction.put("entries", ["G1", "a"], "1a");
      transaction.put("kv", "x", 1);
      transaction.put("kv", "x", 2);
    });
    await database.transact(["entries", "kv"], async (transaction) => {
      expect(await transaction.get("kv", "x")).toBe(2);
      expect(await transaction.get("kv", "y")).toBeUndefined();
      expect(await transaction.get("entries", ["G1", "b"])).toBe("1b");
      expect(await transaction.all("entries")).toEqual(["1a", "1b", "2a"]);
      expect(await transaction.all("entries", "G1")).toEqual(["1a", "1b"]);
      expect(await transaction.all("entries", "G")).toEqual([]);
      expect(await transaction.rows("kv")).toEqual([{ key: "x", value: 2 }]);
    });
  });

  it("removes one or a whole group", async () => {
    const database = await open();
    opened.push(database);
    await database.transact(["entries"], async (transaction) => {
      for (const key of ["a", "b"]) {
        transaction.put("entries", ["G1", key], key);
        transaction.put("entries", ["G2", key], key);
      }
      transaction.remove("entries", ["G2", "a"]);
      transaction.removeAll("entries", "G1");
    });
    const rows = await database.transact(["entries"], (transaction) =>
      transaction.rows("entries"),
    );
    expect(rows).toEqual([{ key: ["G2", "b"], value: "b" }]);
  });

  it("saves nothing when something fails half-way", async () => {
    const database = await open();
    opened.push(database);
    await write(database, "x", 1);
    const failing = database.transact(["kv"], async (transaction) => {
      transaction.put("kv", "x", 2);
      transaction.put("kv", "y", 2);
      await transaction.get("kv", "x");
      throw new ApiError(409, "id_taken");
    });
    await expect(failing).rejects.toMatchObject({ code: "id_taken" });
    expect(await read(database, "x")).toBe(1);
    expect(await read(database, "y")).toBeUndefined();
  });

  it("runs one change after the other", async () => {
    const database = await open();
    opened.push(database);
    await write(database, "n", 0);
    const add = () =>
      database.transact(["kv"], async (transaction) => {
        const n = (await transaction.get<number>("kv", "n")) ?? 0;
        transaction.put("kv", "n", n + 1);
      });
    await Promise.all(Array.from({ length: 20 }, add));
    expect(await read(database, "n")).toBe(20);
  });
});

describe("on disk", () => {
  it("is still there after opening it again", async () => {
    const name = nextName();
    const first = await openDatabase(name);
    await write(first, "x", 1);
    first.close();
    const second = await openDatabase(name);
    opened.push(second);
    expect(second.kind).toBe("disk");
    expect(await read(second, "x")).toBe(1);
  });

  it("asks the browser to really write", async () => {
    const database = await openDatabase(nextName());
    opened.push(database);
    const begin = vi.spyOn(IDBDatabase.prototype, "transaction");
    await write(database, "x", 1);
    expect(begin).toHaveBeenCalledWith(["kv"], "readwrite", {
      durability: "strict",
    });
  });

  it("connects again when the connection was lost", async () => {
    const database = await openDatabase(nextName());
    opened.push(database);
    await write(database, "x", 1);
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementationOnce(
      () => {
        throw new DOMException("closing", "InvalidStateError");
      },
    );
    expect(await read(database, "x")).toBe(1);
  });

  it("says so when the browser refuses for good", async () => {
    const database = await openDatabase(nextName());
    opened.push(database);
    const full = new DOMException("full", "QuotaExceededError");
    const begin = vi
      .spyOn(IDBDatabase.prototype, "transaction")
      .mockImplementation(() => {
        throw full;
      });
    const error = (await write(database, "x", 1).catch(
      (reason: unknown) => reason,
    )) as StorageError;
    expect(error).toBeInstanceOf(StorageError);
    expect(error).toMatchObject({ cause: full, deleted: false });
    expect(begin).toHaveBeenCalledTimes(2);
  });

  it("rejects when storage is blocked", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("no", "SecurityError");
    });
    await expect(openDatabase(nextName())).rejects.toBeInstanceOf(StorageError);
    vi.spyOn(indexedDB, "deleteDatabase").mockImplementation(() => {
      throw new DOMException("no", "SecurityError");
    });
    await expect(deleteDatabase(nextName())).resolves.toBeUndefined();
  });

  it("tells who has it open when it is deleted, and stays deleted", async () => {
    const name = nextName();
    const onDeleted = vi.fn();
    const database = await openDatabase(name, onDeleted);
    await write(database, "secret", 1);
    await deleteDatabase(name);
    expect(onDeleted).toHaveBeenCalledTimes(1);
    await expect(read(database, "secret")).rejects.toMatchObject({
      deleted: true,
    });
    const again = await openDatabase(name);
    opened.push(again);
    expect(await read(again, "secret")).toBeUndefined();
  });

  it("gets the stores that a newer version has added, and keeps the rest", async () => {
    const name = nextName();
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const queue = request.result.createObjectStore("queue");
      queue.put("not sent", "Q");
    };
    await new Promise((resolve) => (request.onsuccess = resolve));
    request.result.close();
    const database = await openDatabase(name, undefined, 2);
    opened.push(database);
    await write(database, "x", 1);
    expect(await read(database, "x")).toBe(1);
    const queue = await database.transact(["queue"], (transaction) =>
      transaction.rows("queue"),
    );
    expect(queue).toEqual([{ key: "Q", value: "not sent" }]);
  });

  it("tells a newer version in another tab from being deleted", async () => {
    const name = nextName();
    const onLost = vi.fn();
    const old = await openDatabase(name, onLost);
    await write(old, "x", 1);
    const newer = await openDatabase(name, onLost, 2);
    expect(onLost.mock.calls).toEqual([["outdated"]]);
    expect(await read(newer, "x")).toBe(1);
    // What this tab does until it is loaded again must not look like the end of the account.
    await expect(write(old, "x", 2)).rejects.toMatchObject({ deleted: false });
    await deleteDatabase(name);
    expect(onLost.mock.calls).toEqual([["outdated"], ["deleted"]]);
  });

  it("does not come back to life after closing", async () => {
    const database = await openDatabase(nextName());
    database.close();
    await expect(read(database, "x")).rejects.toMatchObject({ deleted: true });
  });
});

describe("copying", () => {
  it("takes everything, or only some stores", async () => {
    const from = memoryDatabase();
    await from.transact(["kv", "drafts"], async (transaction) => {
      transaction.put("kv", "x", 1);
      transaction.put("drafts", "d", 2);
    });
    const all = memoryDatabase();
    await write(all, "old", 0);
    await copyDatabase(from, all);
    const some = memoryDatabase();
    await copyDatabase(from, some, ["drafts"]);
    const rows = (database: Database) =>
      database.transact(["kv", "drafts"], async (transaction) => [
        await transaction.rows("kv"),
        await transaction.rows("drafts"),
      ]);
    const drafts = [{ key: "d", value: 2 }];
    expect(await rows(all)).toEqual([
      [
        { key: "old", value: 0 },
        { key: "x", value: 1 },
      ],
      drafts,
    ]);
    expect(await rows(some)).toEqual([[], drafts]);
  });

  it("does not replace what a database in use knows about the server", async () => {
    const fill = async (name: string, generation: number) => {
      const database = memoryDatabase();
      await database.transact(["kv", "groups", "queue"], async (all) => {
        all.put("kv", "home", { generation, name });
        all.put("groups", "G", name);
        all.put("queue", name, name);
      });
      return database;
    };
    const [from, to] = [await fill("old", 9), await fill("new", 4)];
    await handOver(from, to);
    await to.transact(["kv", "groups", "queue"], async (transaction) => {
      expect(await transaction.get("kv", "home")).toEqual({
        generation: 5,
        name: "new",
      });
      expect(await transaction.get("groups", "G")).toBe("new");
      expect(await transaction.all("queue")).toEqual(["new", "old"]);
    });
    const empty = memoryDatabase();
    await handOver(from, empty);
    expect(await read(empty, "home")).toMatchObject({ generation: 9 });
  });
});

describe("when the browser stops saving", () => {
  const broken = (isReadable: boolean) => {
    const source = memoryDatabase();
    let isFull = false;
    const database: Database = {
      kind: "disk",
      transact: (stores, run) => {
        // Copying asks for all stores at once.
        const isAllowed = !isFull || (isReadable && stores.length > 1);
        return isAllowed
          ? source.transact(stores, run)
          : Promise.reject(new StorageError("full"));
      },
      close: vi.fn(),
    };
    return { database, fill: () => (isFull = true) };
  };

  it("goes on in memory with everything there was", async () => {
    const { database, fill } = broken(true);
    const onLost = vi.fn();
    const safe = resilient(database, onLost);
    await write(safe, "x", 1);
    expect(safe.kind).toBe("disk");
    fill();
    await Promise.all([write(safe, "y", 2), write(safe, "z", 3)]);
    expect(safe.kind).toBe("memory");
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(await read(safe, "x")).toBe(1);
    expect(await read(safe, "y")).toBe(2);
    expect(await read(safe, "z")).toBe(3);
  });

  it("does not pretend that everything is gone", async () => {
    const { database, fill } = broken(false);
    const onLost = vi.fn();
    const safe = resilient(database, onLost);
    fill();
    await expect(write(safe, "y", 2)).rejects.toMatchObject({ status: 500 });
    expect(onLost).not.toHaveBeenCalled();
    expect(safe.kind).toBe("disk");
  });

  it("passes on that it was deleted, and what is not about storage", async () => {
    const source = await openDatabase(nextName());
    const safe = resilient(source, () => undefined);
    const refused = new ApiError(404, "not_found");
    await expect(
      safe.transact(["kv"], () => Promise.reject(refused)),
    ).rejects.toBe(refused);
    safe.close();
    await expect(read(safe, "x")).rejects.toMatchObject({ deleted: true });
  });
});
