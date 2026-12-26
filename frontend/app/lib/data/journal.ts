import type { Ulid } from "../client";

export interface JournalStorage extends Pick<
  Storage,
  "getItem" | "setItem" | "removeItem"
> {
  keys(): string[];
}

/** Removes everything whose key starts like this. */
export function forget(storage: JournalStorage, prefix: string): void {
  try {
    for (const key of storage.keys()) {
      if (key.startsWith(prefix)) storage.removeItem(key);
    }
  } catch {
    // Storage is blocked, so there is nothing.
  }
}

/**
 * What is shown but not in the database yet. IndexedDB answers later, and a page that goes away takes along what it
 * has not finished. This storage takes a value at once, so the next page finds it here. Each record has a key of its
 * own: tabs do not get into each other's way, and a long queue is not written again with every step.
 */
export class Journal {
  private readonly kept = new Map<Ulid, unknown>();
  private isClosed = false;

  constructor(
    private readonly storage: JournalStorage,
    /** Null as long as it is not known whose changes these are. */
    private readonly prefix: () => string | null,
  ) {}

  /** Holds exactly these from now on, besides those of other tabs. False when the browser does not take them. */
  keep(records: ReadonlyMap<Ulid, unknown>): boolean {
    let isComplete = true;
    for (const [id, value] of records) {
      if (this.kept.get(id) === value) continue;
      if (this.write(id, value)) this.kept.set(id, value);
      else isComplete = false;
    }
    for (const id of this.kept.keys()) {
      if (records.has(id)) continue;
      this.kept.delete(id);
      this.remove(id);
    }
    return isComplete;
  }

  private write(id: Ulid, value: unknown): boolean {
    const prefix = this.prefix();
    if (prefix === null || this.isClosed) return false;
    try {
      this.storage.setItem(prefix + id, JSON.stringify(value));
      return true;
    } catch {
      return false; // blocked or full
    }
  }

  /** Takes nothing new: what belongs to somebody who has left must not come back. */
  close(): void {
    this.isClosed = true;
  }

  /** The records of pages that are gone, or are about to finish them. Oldest first. */
  read(): [Ulid, unknown][] {
    const prefix = this.prefix();
    if (prefix === null) return [];
    try {
      return this.storage
        .keys()
        .filter((key) => key.startsWith(prefix))
        .map((key) => key.slice(prefix.length))
        .filter((id) => !this.kept.has(id))
        .sort()
        .map((id) => [id, parse(this.storage.getItem(prefix + id))]);
    } catch {
      return [];
    }
  }

  /** Not needed any more, unless this page has taken it over. */
  remove(id: Ulid): void {
    if (this.kept.has(id)) return;
    try {
      this.storage.removeItem(`${this.prefix()}${id}`);
    } catch {
      // Storage is blocked, so there is nothing.
    }
  }
}

function parse(text: string | null): unknown {
  try {
    return JSON.parse(text ?? "null");
  } catch {
    return null;
  }
}
