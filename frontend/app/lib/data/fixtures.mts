import type {
  ApiClient,
  EntryInput,
  Group,
  GroupInput,
  Mutation,
  NewEntry,
  Profile,
} from "../client";
import { ulid } from "../ulid";
import { LocalImages } from "./blobs";
import {
  type Database,
  memoryDatabase,
  openDatabase,
  StorageError,
} from "./database";
import { Journal } from "./journal";
import { Reader } from "./reader";
import { ApiError } from "./retry";
import { Store } from "./store";
import { createTrialApi, type TrialClient } from "./trial";

export const G = "01JGGR0VP00000000000000001";
export const ADA = "01JGMEMBER000000000000ADA0";
export const BEN = "01JGMEMBER000000000000BEN0";
export const MIA = "01JGMEMBER000000000000M1A0";

export const PROFILE: Profile = {
  name: "Ada",
  emoji: "🦊",
  color: "sky",
  imageId: null,
  currency: "EUR",
  hidden: [],
};

export function groupInput(change: Partial<GroupInput> = {}): GroupInput {
  return {
    id: G,
    name: "Lisbon",
    emoji: "🏖️",
    color: "coral",
    currency: "EUR",
    me: { id: ADA, name: "Ada" },
    members: [
      { id: BEN, name: "Ben" },
      { id: MIA, name: "Mia" },
    ],
    ...change,
  };
}

export function input(change: Partial<EntryInput> = {}): EntryInput {
  const amount = change.amount ?? 3000;
  return {
    kind: "expense",
    title: "Dinner",
    category: "food",
    note: "",
    date: "2026-06-10",
    amount,
    currency: "EUR",
    rate: null,
    baseAmount: amount,
    payers: { [ADA]: amount },
    split: { mode: "equal", members: [ADA, BEN, MIA] },
    method: null,
    ...change,
  };
}

export function entry(change: Partial<NewEntry> = {}): NewEntry {
  return { ...input(change), id: change.id ?? ulid() };
}

export function payment(
  from: string,
  to: string,
  amount: number,
): Partial<NewEntry> {
  return {
    kind: "payment",
    title: "",
    category: null,
    amount,
    payers: { [from]: amount },
    split: { mode: "exact", values: { [to]: amount } },
    method: "cash",
  };
}

type Without<M> = M extends Mutation ? Omit<M, "id" | "scope"> : never;

/** A mutation with a new id and the scope it belongs to. */
export function change(mutation: Without<Mutation>): Mutation {
  const scope =
    mutation.kind === "profile.put"
      ? "me"
      : mutation.kind === "group.create"
        ? mutation.group.id
        : mutation.groupId;
  return { ...mutation, id: ulid(), scope };
}

export const JPEG = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3])], {
  type: "image/jpeg",
});

type Fault =
  /** Never arrives. */
  | "down"
  /** Arrives, but the answer does not. */
  | "lost"
  | ApiError;

/** A server that can be unreachable, slow or in a bad mood. */
export class FakeServer {
  readonly api: TrialClient;
  /** Applied to the next writes, one each. Null lets one through. */
  faults: (Fault | null)[] = [];
  isDown = false;
  /** Names of the calls that arrived, with the id of the entry if there is one. */
  readonly calls: string[] = [];
  gate: Promise<void> | null = null;

  constructor(database: Database = memoryDatabase()) {
    this.api = createTrialApi(database);
  }

  client(kind: ApiClient["kind"] = "cloud"): ApiClient {
    return new Proxy(this.api, {
      get: (api, name: keyof ApiClient) => {
        const method = api[name];
        if (typeof method !== "function") return kind;
        return (...args: never[]) =>
          this.call(name, () =>
            (method as (...values: never[]) => Promise<unknown>)(...args),
          );
      },
    });
  }

  private async call(name: string, run: () => Promise<unknown>) {
    const isRead = /^(get|list)/.test(name);
    const fault = isRead ? undefined : this.faults.shift();
    if (this.gate && !isRead) await this.gate;
    if (this.isDown || fault === "down") throw new ApiError(0, "network");
    if (fault instanceof ApiError) throw fault;
    this.calls.push(name);
    const result = await run();
    if (fault === "lost") throw new ApiError(0, "network");
    return result;
  }

  /** Everything in the group, straight from the server. */
  async titles(group = G): Promise<string[]> {
    const { items } = await this.api.listEntries(group, { limit: 200 });
    return items.map(({ title }) => title).sort();
  }

  /** With a profile, a group and what else a test needs. */
  async fill(entries: NewEntry[] = []): Promise<Group> {
    await this.api.putProfile(PROFILE);
    const group = await this.api.createGroup(groupInput());
    for (const each of entries) await this.api.createEntry(G, each);
    return group;
  }
}

/** Storage that answers at once. */
export class FakeStorage {
  items = new Map<string, string>();
  isBlocked = false;
  private check() {
    if (this.isBlocked) throw new DOMException("no", "SecurityError");
  }
  getItem(key: string) {
    this.check();
    return this.items.get(key) ?? null;
  }
  setItem(key: string, value: string) {
    this.check();
    this.items.set(key, value);
  }
  removeItem(key: string) {
    this.check();
    this.items.delete(key);
  }
  keys() {
    this.check();
    return [...this.items.keys()];
  }
}

/** How far the last change of a page came when the page was gone. */
export type End =
  /** The transaction never came to its end. */
  | "unsaved"
  /** The database has saved it, but the page did not hear that any more. */
  | "unnoticed";

const never = new Promise<never>(() => undefined);

export interface Tab {
  store: Store;
  reader: Reader;
  images: LocalImages;
  titles(group?: string): string[];
  /** Lets the page finish what it is saving. */
  close(): Promise<void>;
  /** Reloaded or crashed: from now on nothing of the page runs any more. */
  vanish(how?: End): Promise<void>;
  /** From now on the browser saves nothing of this page any more. */
  breakDisk(): void;
}

/** Tabs of one browser: they share the storage, the lock and the channel. */
export class Browser {
  private lock: Promise<unknown> = Promise.resolve();
  readonly tabs: Tab[] = [];
  /** Without a name every tab keeps its state in memory. */
  constructor(
    readonly server: FakeServer,
    readonly disk: string | null,
    private readonly now: () => number = () => Date.now(),
  ) {}
  readonly storage = new FakeStorage();

  async open(database?: Database): Promise<Tab> {
    const real =
      database ??
      (this.disk ? await openDatabase(this.disk) : memoryDatabase());
    let end: End | null = null;
    let isBroken = false;
    let gone = () => {};
    const isGone = new Promise<void>((resolve) => (gone = resolve));
    const db: Database = {
      kind: real.kind,
      close: () => real.close(),
      transact: async (stores, run) => {
        if (end === "unsaved") return never;
        if (isBroken) throw new StorageError(null);
        const result = await real.transact(stores, run);
        return end ? never : result;
      },
    };
    // The same items for all, until a page is gone: then it writes no more.
    const own = new FakeStorage();
    own.items = this.storage.items;
    const client = this.server.client();
    const images = new LocalImages(db);
    const store = new Store({
      client,
      database: db,
      blobs: images,
      journal: new Journal(own, () => "journal:"),
      now: this.now,
      exclusive: (run) => {
        const next = this.lock.then(() => Promise.race([run(), isGone]));
        this.lock = next.catch(() => undefined);
        return next;
      },
      announce: () => {
        for (const other of this.tabs) {
          if (other !== tab) void other.store.changedElsewhere();
        }
      },
      sent: (scopes) => void reader.after(scopes),
      random: () => 1,
    });
    const reader = new Reader(
      store,
      client,
      this.now,
      () => undefined,
      ({ id, activityCount }) =>
        store.dispatch([
          change({
            kind: "group.link",
            groupId: id,
            patch: { seen: activityCount },
          }),
        ]),
    );
    const tab: Tab = {
      store,
      reader,
      images,
      titles: (group = G) =>
        Object.values(store.get().entries[group] ?? {})
          .map(({ title }) => title)
          .sort(),
      close: async () => {
        this.tabs.splice(this.tabs.indexOf(tab), 1);
        reader.close();
        (await store.release()).close();
      },
      vanish: async (how = "unsaved") => {
        this.tabs.splice(this.tabs.indexOf(tab), 1);
        end = how;
        own.items = new Map(own.items);
        gone();
        reader.close();
        await settle();
        store.close();
        real.close();
      },
      breakDisk: () => void (isBroken = true),
    };
    this.tabs.push(tab);
    await store.sync([G]);
    await store.recover();
    return tab;
  }
}

/** Lets everything run that is only waiting for the disk or for promises. */
export async function settle(rounds = 30): Promise<void> {
  for (let round = 0; round < rounds; round++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}
