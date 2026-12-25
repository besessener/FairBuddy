import type { ImageId, Ulid } from "../client";
import { now } from "../clock";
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

  async get(id: Ulid): Promise<Blob | null> {
    const shown = this.shown.get(id);
    if (shown) return shown;
    const saved = await this.read(id);
    if (!saved) return null;
    const jpeg = new Blob([saved.jpeg], { type: "image/jpeg" });
    this.shown.set(id, jpeg);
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
