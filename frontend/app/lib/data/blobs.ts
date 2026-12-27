import type { ImageId, Ulid } from "../client";
import { now } from "../clock";
import { ulid } from "../ulid";
import { type Database, StorageError } from "./database";
import type { Blobs } from "./send";

interface Saved {
  id: Ulid;
  jpeg: ArrayBuffer; // some browsers cannot save a Blob in private windows
  image: ImageId | null;
  at: number;
}

const DAY_MS = 86_400_000;

/** Pictures that are on their way to the server, or that an undo may need again. */
export class LocalImages implements Blobs {
  /** By own id and, once uploaded, by image id. */
  private readonly shown = new Map<string, Blob>();
  private readonly urls = new Map<string, string>();
  private readonly images = new Map<Ulid, ImageId | null>();
  /** Pictures that are on the disk but not part of a change yet, for example those of drafts. */
  private readonly ready = new Map<Blob, Ulid>();
  private writing = 0;

  constructor(private readonly database: Database) {}

  /** Without storage the picture lives as long as the tab. */
  private async try<R>(run: () => Promise<R>): Promise<R | undefined> {
    try {
      return await run();
    } catch (error) {
      if (error instanceof StorageError) return undefined;
      throw error;
    }
  }

  private read(id: Ulid): Promise<Saved | undefined> {
    return this.try(() =>
      this.database.transact(["images"], (transaction) =>
        transaction.get<Saved>("images", id),
      ),
    );
  }

  async put(id: Ulid, jpeg: Blob, image: ImageId | null = null): Promise<void> {
    this.shown.set(id, jpeg);
    this.images.set(id, image);
    const saved: Saved = {
      id,
      jpeg: await jpeg.arrayBuffer(),
      image,
      at: now(),
    };
    await this.try(() =>
      this.database.transact(["images"], async (transaction) =>
        transaction.put("images", id, saved),
      ),
    );
  }

  /** Keeps a picture before a change needs it, so that a change that is saved never waits for its picture. */
  async prepare(jpeg: Blob): Promise<Ulid> {
    const id = ulid();
    await this.put(id, jpeg);
    this.ready.set(jpeg, id);
    return id;
  }

  /** The id under which a change can name the picture. */
  use(jpeg: Blob): Ulid {
    const known = this.ready.get(jpeg);
    this.ready.delete(jpeg); // Once sent it leaves the disk, so nothing else may rely on it.
    if (known) return known;
    const id = ulid();
    this.writing += 1;
    void this.put(id, jpeg).finally(() => (this.writing -= 1));
    return id;
  }

  /** False while a change that is shown still waits for its picture to be saved. */
  get isSafe(): boolean {
    return this.writing === 0;
  }

  async get(id: Ulid): Promise<Blob | null> {
    return this.shown.get(id) ?? this.found(id, await this.read(id));
  }

  /** Many at once: one by one takes several times as long. */
  async getAll(ids: Ulid[]): Promise<(Blob | null)[]> {
    const missing = ids.filter((id) => !this.shown.has(id));
    if (missing.length > 0) {
      const found = await this.try(() =>
        this.database.transact(["images"], (transaction) =>
          Promise.all(
            missing.map((id) => transaction.get<Saved>("images", id)),
          ),
        ),
      );
      missing.forEach((id, index) => this.found(id, found?.[index]));
    }
    return ids.map((id) => this.shown.get(id) ?? null);
  }

  private found(id: Ulid, saved: Saved | undefined): Blob | null {
    if (!saved) return null;
    const jpeg = new Blob([saved.jpeg], { type: "image/jpeg" });
    this.shown.set(id, jpeg);
    this.ready.set(jpeg, id);
    return jpeg;
  }

  async uploaded(id: Ulid): Promise<ImageId | null> {
    if (this.images.has(id)) return this.images.get(id) ?? null;
    return (await this.read(id))?.image ?? null;
  }

  async keepUploaded(id: Ulid, image: ImageId | null): Promise<void> {
    const jpeg = await this.get(id);
    if (!jpeg) return;
    if (image) this.shown.set(image, jpeg);
    await this.put(id, jpeg, image);
  }

  /** It has arrived. The picture stays visible in this tab without a download. */
  async drop(id: Ulid): Promise<void> {
    await this.try(() =>
      this.database.transact(["images"], async (transaction) =>
        transaction.remove("images", id),
      ),
    );
  }

  /** An address for `<img>`, for pictures this tab has. */
  url(id: string): string | null {
    const known = this.urls.get(id);
    const jpeg = this.shown.get(id);
    if (known || !jpeg) return known ?? null;
    const url = URL.createObjectURL(jpeg);
    this.urls.set(id, url);
    return url;
  }

  /** Only for as long as this tab is open: what others have added does not go on the disk. */
  show(id: string, jpeg: Blob): string {
    if (!this.shown.has(id)) this.shown.set(id, jpeg);
    return this.url(id)!;
  }

  /** Removes what nobody has asked for since yesterday. */
  async sweep(isUsed: (id: Ulid) => boolean): Promise<void> {
    await this.try(() =>
      this.database.transact(["images"], async (transaction) => {
        for (const { id, at } of await transaction.all<Saved>("images")) {
          const isOld = now() - at > DAY_MS;
          if (isOld && !isUsed(id)) transaction.remove("images", id);
        }
      }),
    );
  }

  close(): void {
    this.urls.forEach((url) => URL.revokeObjectURL(url));
    this.urls.clear();
  }
}
