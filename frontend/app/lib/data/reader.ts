import type {
  ApiClient,
  Entry,
  Group,
  GroupId,
  GroupView,
  Home,
  IsoTime,
} from "../client";
import { withoutGroup } from "./persist";
import { type Cursor, groupOf, type Stored } from "./queue";
import { ApiError } from "./retry";
import { isoTime, mergeGroup, without } from "./rules";
import type { Store } from "./store";

const FRESH_MS = 30_000;
const PAGE = 200;
const INDEX_LAG_MS = 2_000;
const HOME_TRIES = 3;

/** Home names all my groups, so one that is missing is gone, unless home is older than a write of mine. */
function receiveHome(
  stored: Stored,
  home: Home,
  at: IsoTime,
  isLatest: boolean,
): Stored {
  const { profile, deletedGroups, groups } = home;
  const listed = new Set(groups.map(({ id }) => id));
  const gone = isLatest
    ? Object.keys(stored.base.groups).filter((id) => !listed.has(id))
    : [];
  const kept = gone.reduce(withoutGroup, stored);
  const base = groups.reduce(mergeGroup, {
    ...kept.base,
    profile,
    deletedGroups,
  });
  return { ...kept, base, hasHome: true, syncedAt: at };
}

function withEntries(
  stored: Stored,
  group: GroupId,
  edit: (entries: Record<string, Entry>) => Record<string, Entry>,
): Stored {
  const entries = edit(stored.base.entries[group] ?? {});
  const base = {
    ...stored.base,
    entries: { ...stored.base.entries, [group]: entries },
  };
  return { ...stored, base };
}

function put(
  held: Record<string, Entry>,
  entries: Entry[],
): Record<string, Entry> {
  const newer = entries.filter(
    ({ id, version }) => version >= (held[id]?.version ?? 0),
  );
  return {
    ...held,
    ...Object.fromEntries(newer.map((entry) => [entry.id, entry])),
  };
}

function receiveEntries(
  stored: Stored,
  group: GroupId,
  entries: Entry[],
): Stored {
  return withEntries(stored, group, (held) => put(held, entries));
}

/**
 * The answer knows everything up to its revision, so own writes after that go on top again. All of them do as long as
 * the index of the server lags behind, or an expense that was just added would vanish for a moment.
 */
function known(stored: Stored, group: Group, isLagging = false): Stored {
  const { id, revision, lastActivityId } = group;
  const written = (stored.written[id] ?? []).filter(
    (own) => isLagging || own.revision > revision,
  );
  const cursor: Cursor = { known: revision, since: lastActivityId };
  const next = withEntries(stored, id, (held) => {
    const live = written.filter(({ entry }) => !entry.deletedAt);
    const kept = written.reduce(
      (entries, { entry }) => without(entries, entry.id),
      held,
    );
    return put(
      kept,
      live.map(({ entry }) => entry),
    );
  });
  return {
    ...next,
    base: mergeGroup(next.base, group),
    cursors: { ...next.cursors, [id]: cursor },
    written: { ...next.written, [id]: written },
  };
}

function receiveChanges(stored: Stored, { group, changes }: GroupView): Stored {
  const { id, revision } = group;
  const cursor = stored.cursors[id];
  if (!changes || (cursor && cursor.known > revision)) return stored;
  const next = withEntries(stored, id, (held) =>
    put(changes.removed.reduce(without<Entry>, held), changes.entries),
  );
  return known(next, group);
}

/** All pages are in: what none of them had does not exist any more. */
function receiveAll(
  stored: Stored,
  group: Group,
  ids: ReadonlySet<string>,
): Stored {
  const next = withEntries(stored, group.id, (held) =>
    Object.fromEntries(Object.entries(held).filter(([id]) => ids.has(id))),
  );
  return known(next, group, ids.size < group.entryCount);
}

/** Brings the confirmed state up to date: home and the groups that are open. */
export class Reader {
  private readonly opened = new Map<GroupId, number>();
  private readonly readAt = new Map<string, number>();
  private readonly running = new Map<string, Promise<void>>();
  private readonly errors = new Map<string, ApiError>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private readonly abort = new AbortController();

  constructor(
    private readonly store: Store,
    private readonly client: ApiClient,
    private readonly now: () => number,
    /** A status has changed without a change of the state. */
    private readonly changed: () => void,
    /** A group is on the screen, up to date and with something unread. */
    private readonly seen: (group: Group) => void,
  ) {}

  /** Null while everything is fine. */
  error(key: GroupId | "home"): ApiError | null {
    return this.errors.get(key) ?? null;
  }

  isOpen(group: GroupId): boolean {
    return this.opened.has(group);
  }

  close(): void {
    this.abort.abort();
    this.timers.forEach(clearTimeout);
  }

  home(force = false): Promise<void> {
    return this.read("home", force, () => this.readHome());
  }

  group(id: GroupId, force = false): Promise<void> {
    const { base, cursors } = this.store.getStored();
    // Home can know a newer revision than the entries that are here.
    const isBehind = base.groups[id]?.revision !== cursors[id]?.known;
    // What is on its way mostly brings all of it.
    const running = this.running.get(id);
    if (isBehind && running && !force)
      return running.then(() => this.group(id));
    return this.read(id, force || isBehind, () => this.readGroup(id));
  }

  /** Keeps a group up to date until the returned function is called. */
  open(id: GroupId): () => void {
    this.opened.set(id, (this.opened.get(id) ?? 0) + 1);
    void this.store
      .sync([id])
      .then(() => this.group(id))
      .catch(() => undefined); // closed in between
    return () => {
      const left = (this.opened.get(id) ?? 1) - 1;
      if (left > 0) this.opened.set(id, left);
      else this.opened.delete(id);
    };
  }

  /** Home and everything that is open. */
  async all(force = false): Promise<void> {
    const groups = [...this.opened.keys()].map((id) => this.group(id, force));
    await Promise.all([this.home(force), ...groups]);
  }

  /** Reads again what a write has touched. */
  async after(scopes: Iterable<GroupId | "me">): Promise<void> {
    const { cursors } = this.store.getStored();
    const keys = [...scopes].map((scope) =>
      scope !== "me" && (this.isOpen(scope) || scope in cursors)
        ? scope
        : "home",
    );
    await Promise.all(
      [...new Set(keys)].map((key) =>
        key === "home" ? this.home(true) : this.group(key, true),
      ),
    );
  }

  /** At most one read per key at a time, and none that is not needed. */
  private read(
    key: string,
    force: boolean,
    run: () => Promise<void>,
  ): Promise<void> {
    const running = this.running.get(key);
    if (running) {
      // It may have started before the write that this read is for.
      return force ? running.then(() => this.read(key, force, run)) : running;
    }
    const age = this.now() - (this.readAt.get(key) ?? -Infinity);
    if (!force && age < FRESH_MS) return Promise.resolve();
    const reading = this.guard(key, run).finally(() =>
      this.running.delete(key),
    );
    this.running.set(key, reading);
    return reading;
  }

  /** What is shown stays when a read fails. */
  private async guard(key: string, run: () => Promise<void>): Promise<void> {
    const failed = this.errors.delete(key);
    if (failed) this.changed();
    try {
      await run();
      this.readAt.set(key, this.now());
    } catch (error) {
      if (this.abort.signal.aborted) return;
      this.readAt.delete(key);
      this.errors.set(
        key,
        error instanceof ApiError ? error : new ApiError(500, "internal"),
      );
      this.changed();
    }
  }

  private async readHome(): Promise<void> {
    for (let tries = 1; ; tries++) {
      const { writes } = this.store;
      const home = await this.client.getHome(this.abort.signal);
      const isLatest = writes === this.store.writes;
      if (!isLatest && tries < HOME_TRIES) continue;
      const at = isoTime(this.now());
      await this.store.commit((stored) => [
        receiveHome(stored, home, at, isLatest),
        undefined,
      ]);
      return;
    }
  }

  private async readGroup(id: GroupId): Promise<void> {
    const isUnsent = this.store
      .getStored()
      .queue.some(
        ({ mutation }) =>
          mutation.kind === "group.create" && groupOf(mutation) === id,
      );
    if (isUnsent) return;
    try {
      await this.readChanges(id);
      await this.store.markSynced(isoTime(this.now()));
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "not_found") {
        throw error;
      }
      await this.store.commit((stored) => [
        withoutGroup(stored, id),
        undefined,
      ]);
      throw error;
    }
    const group = this.store.get().groups[id];
    if (group && group.unread > 0 && this.isOpen(id)) this.seen(group);
  }

  private async readChanges(id: GroupId): Promise<void> {
    const cursor = this.store.getStored().cursors[id];
    if (!cursor) return this.readAll(id);
    const { signal } = this.abort;
    const view = await this.client.getGroup(id, { ...cursor }, signal);
    if (!view) return;
    if (!view.changes) return this.readAll(id);
    await this.store.commit(
      (stored) => [receiveChanges(stored, view), undefined],
      [id],
    );
  }

  private async readAll(id: GroupId): Promise<void> {
    const { signal } = this.abort;
    const view = await this.client.getGroup(id, { entries: PAGE }, signal);
    if (!view) return;
    const ids = new Set<string>();
    let page = view.page;
    while (page) {
      const { items, next } = page;
      items.forEach((entry) => ids.add(entry.id));
      await this.store.commit(
        (stored) => {
          const base = mergeGroup(stored.base, view.group);
          return [receiveEntries({ ...stored, base }, id, items), undefined];
        },
        [id],
      );
      page = next
        ? await this.client.listEntries(
            id,
            { before: next, limit: PAGE },
            signal,
          )
        : null;
    }
    const isComplete = ids.size === view.group.entryCount;
    await this.store.commit(
      (stored) => [receiveAll(stored, view.group, ids), undefined],
      [id],
    );
    if (!isComplete) this.readAgain(id);
  }

  /** The index of the server can lag a moment behind. */
  private readAgain(id: GroupId): void {
    if (this.lagged.has(id)) return;
    this.lagged.add(id);
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      void this.store
        .commit((stored) => [
          { ...stored, cursors: without(stored.cursors, id) },
          undefined,
        ])
        .then(() => this.group(id, true));
    }, INDEX_LAG_MS);
    this.timers.add(timer);
  }
  /** Groups that were read twice for that reason. Once is enough. */
  private readonly lagged = new Set<GroupId>();
}
