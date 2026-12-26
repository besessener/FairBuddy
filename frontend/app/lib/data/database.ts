import { ApiError } from "./retry";

/** The stores of both databases. The cloud one leaves the last four empty. */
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
] as const;
export type StoreName = (typeof STORES)[number];
/** Raise it with every new store: only then does a device that has the others get it as well. */
const VERSION = 1;
/** Pairs are a group id and the id of something in it. */
type Key = string | [group: string, id: string];

interface Row {
  key: Key;
  value: unknown;
}

/** Everything in one transaction is saved together or not at all. */
export interface Transaction {
  get<V>(store: StoreName, key: Key): Promise<V | undefined>;
  /** In the order of the keys. With `group`, only what has that group in its key. */
  all<V>(store: StoreName, group?: string): Promise<V[]>;
  /** Everything in the store together with its keys. */
  rows(store: StoreName): Promise<Row[]>;
  put(store: StoreName, key: Key, value: unknown): void;
  remove(store: StoreName, key: Key): void;
  /** Removes everything that has the group in its key. */
  removeAll(store: StoreName, group: string): void;
}
export interface Database {
  readonly kind: "disk" | "memory";
  /**
   * `run` may only wait for the transaction itself, and it can be called twice when the connection was lost.
   * If it rejects, nothing is saved. Rejects with `StorageError` when the browser cannot save or read.
   */
  transact<R>(
    stores: StoreName[],
    run: (transaction: Transaction) => Promise<R>,
  ): Promise<R>;
  close(): void;
}

export class StorageError extends Error {
  constructor(
    cause: unknown,
    /** Closed for good, or another tab has deleted the database. */
    readonly deleted = false,
  ) {
    super("storage", { cause });
  }
}

function answer<R>(request: IDBRequest<R>): Promise<R> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** An array sorts after every string, so this covers all keys that start with the group. */
function keysOf(group: string): IDBKeyRange {
  return IDBKeyRange.bound([group], [group, []]);
}

function begin(database: IDBDatabase, stores: StoreName[]) {
  // "strict": an expense that is shown as saved must survive a power cut.
  const transaction = database.transaction(stores, "readwrite", {
    durability: "strict",
  });
  const done = new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
  const store = (name: StoreName) => transaction.objectStore(name);
  const access: Transaction = {
    get: (name, key) => answer(store(name).get(key)),
    all: (name, group) =>
      answer(store(name).getAll(group ? keysOf(group) : undefined)),
    rows: async (name) => {
      const [keys, values] = await Promise.all([
        answer(store(name).getAllKeys()),
        answer(store(name).getAll()),
      ]);
      return keys.map((key, index) => ({
        key: key as Key,
        value: values[index],
      }));
    },
    put: (name, key, value) => void store(name).put(value, key),
    remove: (name, key) => void store(name).delete(key),
    removeAll: (name, group) => void store(name).delete(keysOf(group)),
  };
  return { access, done, abort: () => transaction.abort() };
}

async function runIn<R>(
  database: IDBDatabase,
  stores: StoreName[],
  run: (transaction: Transaction) => Promise<R>,
): Promise<R> {
  const { access, done, abort } = begin(database, stores);
  try {
    const result = await run(access);
    await done;
    return result;
  } catch (error) {
    done.catch(() => undefined);
    try {
      abort();
    } catch {
      // It has already ended.
    }
    throw error;
  }
}

/**
 * Why another tab wants the database for itself: it deletes it (sign-out, or the end of the trial), or it runs a newer
 * version of the app. From then on the version here cannot open it any more.
 */
type Loss = "deleted" | "outdated";

async function connect(
  name: string,
  version: number,
  onLost: (why: Loss) => void,
): Promise<IDBDatabase> {
  const request = indexedDB.open(name, version);
  request.onupgradeneeded = () => {
    const { result } = request;
    STORES.filter((store) => !result.objectStoreNames.contains(store)).forEach(
      (store) => result.createObjectStore(store),
    );
  };
  const database = await answer(request);
  database.onversionchange = ({ newVersion }) => {
    // The other tab waits for this.
    database.close();
    onLost(newVersion === null ? "deleted" : "outdated");
  };
  return database;
}

/** Rejects with `StorageError` when the browser does not allow it. */
export async function openDatabase(
  name: string,
  onLost: (why: Loss) => void = () => undefined,
  version = VERSION,
): Promise<Database> {
  let deleted = false;
  let closed = false;
  const open = () =>
    connect(name, version, (why) => {
      deleted = why === "deleted";
      onLost(why);
    }).catch((error: unknown) => {
      throw new StorageError(error);
    });
  let connection = await open();
  return {
    kind: "disk",
    async transact(stores, run) {
      for (let first = true; ; first = false) {
        try {
          return await runIn(connection, stores, run);
        } catch (error) {
          if (!(error instanceof DOMException)) throw error;
          if (closed || deleted || !first) {
            throw new StorageError(error, closed || deleted);
          }
          // iOS drops the connection of a page that was in the background.
          connection.close();
          connection = await open();
        }
      }
    },
    close: () => {
      closed = true;
      connection.close();
    },
  };
}

export async function deleteDatabase(name: string): Promise<void> {
  try {
    await answer(indexedDB.deleteDatabase(name));
  } catch {
    // Storage is blocked, so there is nothing to delete.
  }
}

type Rows = Map<string, Row>;

function inGroup(key: Key, group: string | undefined): boolean {
  return group === undefined || (Array.isArray(key) && key[0] === group);
}

/** Keeps the same promises until the tab is closed. */
export function memoryDatabase(): Database {
  let saved = new Map<StoreName, Rows>(STORES.map((name) => [name, new Map()]));
  let last: Promise<unknown> = Promise.resolve();

  async function transact<R>(run: (transaction: Transaction) => Promise<R>) {
    const draft = new Map(saved);
    const touched = new Set<StoreName>();
    const rows = (name: StoreName) => draft.get(name) as Rows;
    const edit = (name: StoreName) => {
      if (!touched.has(name)) draft.set(name, new Map(rows(name)));
      touched.add(name);
      return rows(name);
    };
    const result = await run({
      get: async <V>(name: StoreName, key: Key) =>
        rows(name).get(String(key))?.value as V | undefined,
      all: async <V>(name: StoreName, group?: string) =>
        [...rows(name)]
          .filter(([, { key }]) => inGroup(key, group))
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([, { value }]) => value as V),
      rows: async (name) => [...rows(name).values()],
      put: (name, key, value) =>
        void edit(name).set(String(key), { key, value }),
      remove: (name, key) => void edit(name).delete(String(key)),
      removeAll: (name, group) =>
        [...rows(name)]
          .filter(([, { key }]) => inGroup(key, group))
          .forEach(([id]) => edit(name).delete(id)),
    });
    saved = draft;
    return result;
  }

  return {
    kind: "memory",
    transact: (_stores, run) => {
      const next = last.then(() => transact(run));
      last = next.catch(() => undefined);
      return next;
    },
    close: () => undefined,
  };
}

/** Copies everything, or only some stores. What is only in the target stays there. */
export async function copyDatabase(
  from: Database,
  to: Database,
  stores: readonly StoreName[] = STORES,
): Promise<void> {
  const rows = await from.transact([...stores], async (transaction) => {
    const all: [StoreName, Row[]][] = [];
    for (const name of stores) all.push([name, await transaction.rows(name)]);
    return all;
  });
  await to.transact([...stores], async (transaction) => {
    for (const [name, list] of rows) {
      for (const { key, value } of list) transaction.put(name, key, value);
    }
  });
}

/** Goes on in memory with a copy as soon as the browser stops saving. */
export function resilient(database: Database, onLost: () => void): Database {
  let current = database;
  let moving: Promise<void> | null = null;

  async function moveToMemory(): Promise<void> {
    const memory = memoryDatabase();
    try {
      await copyDatabase(database, memory);
    } catch {
      // Without a copy it would look as if everything was gone, so better fail and try again later.
      throw new ApiError(500, "internal");
    }
    current = memory;
    onLost();
  }

  return {
    get kind() {
      return current.kind;
    },
    async transact(stores, run) {
      try {
        return await current.transact(stores, run);
      } catch (error) {
        if (!(error instanceof StorageError) || error.deleted) throw error;
        moving ??= moveToMemory().finally(() => {
          moving = null;
        });
        await moving;
        return current.transact(stores, run);
      }
    },
    close: () => current.close(),
  };
}
