import type {
  ApiClient,
  AppState,
  GroupId,
  IsoTime,
  Mutation,
  Ulid,
} from "../client";
import { ulid } from "../ulid";
import { type Database, memoryDatabase, StorageError } from "./database";
import type { Journal } from "./journal";
import {
  readAll,
  readGeneration,
  saveChanges,
  STATE_STORES,
  withEntries,
} from "./persist";
import {
  applyEdit,
  blobOf,
  type Edit,
  groupsOf,
  hasWaiting,
  itemsOf,
  NOTHING,
  type Queued,
  type QueueItem,
  refuse,
  seenIn,
  settle,
  type Step,
  type Stored,
  take,
  viewOf,
} from "./queue";
import { ApiError, backoffMs, isTransient } from "./retry";
import { type Blobs, send } from "./send";

/** Must be pure: it runs on what this tab knows, and again if another tab was faster. */
export type Change<R> = (stored: Stored) => [Stored, R];
type Exclusive = (run: () => Promise<void>) => Promise<void>;

interface Pending {
  change: Change<unknown>;
  input: Stored;
  output: Stored;
  result: unknown;
  /** Set when somebody did it, so that it must not get lost. */
  edit: [Ulid, Edit] | null;
}

export interface StorePorts {
  client: ApiClient;
  database: Database;
  blobs: Blobs & { drop(id: Ulid): Promise<void> };
  /** Null when nothing may stay on this device. */
  journal: Journal | null;
  now(): number;
  /** Runs one after the other across all tabs. */
  exclusive: Exclusive;
  /** Tells the other tabs that something was saved. */
  announce(): void;
  /** After sending: which groups to read again, "me" for home. */
  sent(scopes: ReadonlySet<GroupId | "me">): void;
  random?: () => number;
}

const TAKE_OVER_MS = 30_000;

const nothing: Change<void> = (stored) => [stored, undefined];

/** Stop all sending for a while, not just one group. */
function concernsAll({ status }: ApiError): boolean {
  return status === 0 || status === 429 || status === 503;
}

function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError(500, "internal");
}

/**
 * The state of one account on this device: what the server confirmed plus a queue of own changes. All changes go
 * through `commit`, which shows them at once and saves them in one transaction. What is shown before it is saved is in
 * the journal, so that it also survives when the page is gone in between.
 */
export class Store {
  private database: Database;
  /** What the database holds, as far as this tab knows. */
  private saved: Stored = NOTHING;
  /** Number of `saved`; another number in the database means that another tab was here. */
  private generation = -1;
  /** Shown, but not saved yet. */
  private pending: Pending[] = [];
  private current: Stored = NOTHING;
  /** Null: to be calculated when somebody asks. */
  private view: AppState | null = NOTHING.base;
  private items: QueueItem[] = [];
  private writing: Promise<unknown> = Promise.resolve();
  private readonly listeners = new Set<() => void>();
  /** Whether a page that opens now would find everything that is shown. */
  isSafe = true;

  private sending: Promise<void> | null = null;
  private again = false;
  private failures = 0;
  private readonly waits = new Map<Ulid, number>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private paused = false;
  private closed = false;
  /** Rises with every answer to a write, so that a read can tell whether it is older. */
  writes = 0;
  /** The reason why the last attempt has to be repeated. */
  private lastFailure: ApiError | null = null;

  constructor(private readonly ports: StorePorts) {
    this.database = ports.database;
  }

  /** Also holds drafts and the like. */
  get data(): Database {
    return this.database;
  }

  get = (): AppState => (this.view ??= viewOf(this.current));
  getItems = (): QueueItem[] => this.items;
  getStored = (): Stored => this.current;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** Reads what is saved, also what another tab has saved in the meantime. */
  sync(groups: GroupId[] = []): Promise<void> {
    return this.commit(nothing, groups);
  }

  /** `groups`: whose entries the change needs. Resolves once it is saved, with the result that counts. */
  commit<R>(
    change: Change<R>,
    groups: GroupId[] = [],
    edit: Pending["edit"] = null,
  ): Promise<R> {
    const input = this.current;
    const [output, result] = change(input);
    const pending: Pending = { change, input, output, result, edit };
    this.pending.push(pending);
    this.show(output);
    const saved = this.writing.then(() => this.write(pending, groups));
    this.writing = saved.catch(() => undefined);
    return saved as Promise<R>;
  }

  private async write(pending: Pending, groups: GroupId[]): Promise<unknown> {
    try {
      const saved = await this.transact(pending, groups);
      this.saved = saved.stored;
      this.generation = saved.generation;
      if (saved.changed) this.ports.announce();
      return saved.result;
    } finally {
      this.pending = this.pending.filter((other) => other !== pending);
      this.show(this.replay());
    }
  }

  private async transact(pending: Pending, groups: GroupId[]) {
    const run = () =>
      this.database.transact(STATE_STORES, async (transaction) => {
        let generation = await readGeneration(transaction);
        let stored = this.saved;
        if (generation !== this.generation) {
          stored = await readAll(transaction, Object.keys(stored.base.entries));
        }
        for (const id of groups) {
          if (id in stored.base.entries) continue;
          stored = await withEntries(transaction, stored, id);
        }
        const isExpected = pending.input === stored;
        const [after, result] = isExpected
          ? [pending.output, pending.result]
          : pending.change(stored);
        const changed = after !== stored;
        if (changed) {
          generation += 1;
          saveChanges(transaction, stored, after, generation);
        }
        return { stored: after, result, generation, changed };
      });
    try {
      return await run();
    } catch (error) {
      if (!(error instanceof StorageError) || error.deleted) throw error;
      await this.moveToMemory();
      return run();
    }
  }

  /** The browser does not save any more: go on with everything this tab knows. */
  private async moveToMemory(): Promise<void> {
    this.database.close();
    this.database = memoryDatabase();
    this.generation = 1;
    await this.database.transact(STATE_STORES, async (transaction) =>
      saveChanges(transaction, NOTHING, this.saved, this.generation),
    );
    this.notify();
  }

  /** Puts what is not saved yet on top of what is. */
  private replay(): Stored {
    return this.pending.reduce((stored, pending) => {
      if (pending.input !== stored) {
        pending.input = stored;
        [pending.output, pending.result] = pending.change(stored);
      }
      return pending.output;
    }, this.saved);
  }

  /** The journal has the edits that are on their way to the disk, and a queue in memory until it is sent. */
  private keep({ queue }: Stored): void {
    const records = new Map<Ulid, Edit | Queued>();
    if (this.database.kind === "disk") {
      for (const { edit } of this.pending) if (edit) records.set(...edit);
    } else for (const item of queue) records.set(item.id, item);
    const { journal } = this.ports;
    this.isSafe = journal ? journal.keep(records) : records.size === 0;
  }

  private show(stored: Stored): void {
    this.keep(stored);
    if (stored === this.current) return;
    const { base, queue } = this.current;
    this.current = stored;
    if (base !== stored.base || queue !== stored.queue) {
      this.view = null;
    }
    if (queue !== stored.queue) this.items = itemsOf(stored);
    this.notify();
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  // ------------------------------------------------------------- own changes

  dispatch(mutations: Mutation[], notBefore = 0): void {
    const view = this.get();
    const seen = mutations.map((mutation) => seenIn(view, mutation));
    void this.edit(["enqueueAll", mutations, seen, notBefore]);
  }

  undo(steps: Step[]): void {
    void this.edit(["undo", steps]);
  }

  retry(id: Ulid): void {
    void this.edit(["retry", id]);
  }

  discard(id: Ulid): void {
    void this.edit(["discard", id]);
  }

  keepMine(id: Ulid, restoreId: Ulid): void {
    void this.edit(["keepMine", id, restoreId]);
  }

  /** The change may be sent now. */
  async sendNow(id: Ulid): Promise<void> {
    await this.commit((stored) => {
      const queue = stored.queue.map((item) =>
        item.id === id ? { ...item, notBefore: 0 } : item,
      );
      return [{ ...stored, queue }, undefined];
    });
    await this.flush();
  }

  private async edit(edit: Edit): Promise<void> {
    try {
      await this.save(ulid(), edit);
    } catch (error) {
      // Another tab has signed out: there is no account left to change.
      if (error instanceof StorageError) return;
      throw error;
    }
    await this.flush();
  }

  private save(id: Ulid, edit: Edit): Promise<void> {
    return this.commit(
      (stored) => [applyEdit(stored, id, edit), undefined],
      groupsOf(edit),
      [id, edit],
    );
  }

  /** Finishes what pages that are gone have shown but not saved. Sending it is up to the caller. */
  async recover(): Promise<void> {
    const { journal } = this.ports;
    const found = journal?.read() ?? [];
    if (found.length === 0) return;
    const edits: [Ulid, Edit][] = [];
    const items: Queued[] = [];
    for (const [id, value] of found) {
      if (Array.isArray(value)) edits.push([id, value as Edit]);
      else if (value) items.push(value as Queued);
    }
    if (items.length > 0) {
      items.sort((a, b) => a.position - b.position);
      edits.unshift([ulid(), ["restore", items]]);
    }
    for (const [id, edit] of edits) {
      try {
        await this.save(id, edit);
      } catch {
        // Written by another version that this one does not understand. It must not be in the way for ever.
      }
    }
    found.forEach(([id]) => journal?.remove(id));
  }

  // ----------------------------------------------------------------- sending

  /** Sends what can be sent. `now` forgets the waiting time after a failure: back online, or the person asks. */
  flush(now = false): Promise<void> {
    if (now) this.waits.clear();
    if (this.closed || this.paused) return Promise.resolve();
    this.again = true;
    this.sending ??= this.ports
      .exclusive(async () => {
        while (this.again) {
          this.again = false;
          await this.drain();
        }
      })
      .catch((error: unknown) => {
        if (!(error instanceof StorageError)) throw error;
        this.close();
      })
      .finally(() => {
        this.sending = null;
      });
    return this.sending;
  }

  /** Signed in again. */
  resume(): void {
    this.paused = false;
    void this.flush(true);
  }

  private async drain(): Promise<void> {
    const scopes = new Set<GroupId | "me">();
    clearTimeout(this.timer);
    for (;;) {
      if (this.closed || this.paused) break;
      const now = this.ports.now();
      const { item, wake } = await this.commit((stored) =>
        take(stored, now, this.waits),
      );
      if (!item) {
        this.wakeAt(wake);
        break;
      }
      const isDone = await this.sendOne(item);
      if (isDone && item.mutation.kind !== "group.link")
        scopes.add(item.mutation.scope);
    }
    if (scopes.size > 0 && !this.closed) this.ports.sent(scopes);
  }

  /**
   * Another tab has saved something. It also sends the queue; this tab only looks after it in case the other one
   * was closed in between.
   */
  async changedElsewhere(): Promise<void> {
    this.writes += 1;
    await this.sync();
    if (this.items.length > 0 && !this.sending) {
      this.wakeAt(this.ports.now() + TAKE_OVER_MS);
    }
  }

  private wakeAt(time: number | null): void {
    clearTimeout(this.timer);
    if (time === null) return;
    const ms = Math.max(0, time - this.ports.now());
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  /** Whether the server has decided, one way or the other. */
  private async sendOne(item: Queued): Promise<boolean> {
    try {
      const { client, blobs } = this.ports;
      const receipt = await send(client, item.mutation, blobs);
      this.writes += 1;
      this.failures = 0;
      this.lastFailure = null;
      this.waits.delete(item.id);
      await this.commit(
        (stored) => [settle(stored, item, receipt), undefined],
        [item.mutation.scope].filter((scope) => scope !== "me"),
      );
      const blob = blobOf(item.mutation);
      if (blob) await blobs.drop(blob);
      return true;
    } catch (error) {
      if (error instanceof StorageError) {
        this.close();
        return false;
      }
      return this.fail(item, toApiError(error));
    }
  }

  private async fail(item: Queued, error: ApiError): Promise<boolean> {
    if (error.status === 401) {
      this.paused = true;
      return false;
    }
    if (error.status === 410) {
      this.close();
      return false;
    }
    if (isTransient(error)) {
      this.failures += 1;
      this.lastFailure = error;
      const ms =
        error.retryAfterMs ?? backoffMs(this.failures, this.ports.random);
      const until = this.ports.now() + ms;
      const others = concernsAll(error) ? this.current.queue : [item];
      others.forEach(({ id }) => this.waits.set(id, until));
      return false;
    }
    await this.commit((stored) => [refuse(stored, item.id, error), undefined]);
    return true;
  }

  /** Rejects when changes that a call relies on cannot be sent at the moment. */
  async settled(scope?: GroupId): Promise<void> {
    await this.flush(true);
    if (!hasWaiting(this.current, scope)) return;
    if (this.paused) throw new ApiError(401, "unauthorized");
    throw this.lastFailure ?? new ApiError(0, "network");
  }

  /** Nothing is sent or shown any more. */
  close(): void {
    this.closed = true;
    this.ports.journal?.close();
    clearTimeout(this.timer);
    this.listeners.clear();
  }

  /** Stops, waits for what is being saved, and hands over the database. */
  async release(): Promise<Database> {
    this.close();
    await this.writing;
    return this.database;
  }

  markSynced(at: IsoTime): Promise<void> {
    return this.commit((stored) => [{ ...stored, syncedAt: at }, undefined]);
  }
}
