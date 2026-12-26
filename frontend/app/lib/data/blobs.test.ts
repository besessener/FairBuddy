import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiClient, Mutation } from "../client";
import { setClock } from "../clock";
import { LocalImages } from "./blobs";
import { type Database, memoryDatabase, StorageError } from "./database";
import { change, G, JPEG } from "./fixtures.mjs";
import { ApiError } from "./retry";
import { send } from "./send";

const ID = "01JGB10B000000000000000001";
const IMAGE = "01JG1MAGE00000000000000001";
const DAY = 86_400_000;
let database: Database;
let images: LocalImages;
let now: number;

beforeEach(() => {
  now = 1_000_000_000;
  setClock(() => now);
  database = memoryDatabase();
  images = new LocalImages(database);
});
afterEach(() => {
  setClock(null);
  vi.restoreAllMocks();
});
/** What another tab, or this one after a reload, finds. */
const reload = () => new LocalImages(database);

describe("pictures on this device", () => {
  it("are still there after a reload", async () => {
    await images.put(ID, JPEG);
    const found = await reload().get(ID);
    expect(found?.type).toBe("image/jpeg");
    expect(await found?.arrayBuffer()).toEqual(await JPEG.arrayBuffer());
    expect(await images.get(IMAGE)).toBeNull();
  });

  it("are read all at once, what is missing left empty", async () => {
    await images.put(ID, JPEG);
    const next = reload();
    const transact = vi.spyOn(database, "transact");
    expect(await next.getAll([ID, IMAGE, ID])).toEqual([JPEG, null, JPEG]);
    expect(transact).toHaveBeenCalledTimes(1);
    expect(await next.getAll([ID])).toEqual([await next.get(ID)]);
    expect(next.url(ID)).toMatch(/^blob:/);
    expect(transact).toHaveBeenCalledTimes(1);
    transact.mockRejectedValue(new StorageError("gone"));
    expect(await reload().getAll([ID])).toEqual([null]);
  });

  it("remember under which id they were uploaded", async () => {
    await images.put(ID, JPEG);
    expect(await images.uploaded(ID)).toBeNull();
    await images.keepUploaded(ID, IMAGE);
    expect(await images.uploaded(ID)).toBe(IMAGE);
    expect(await reload().uploaded(ID)).toBe(IMAGE);
    expect(await images.get(IMAGE)).toBe(JPEG);
    await images.keepUploaded(ID, null);
    expect(await images.uploaded(ID)).toBeNull();
    expect(await reload().uploaded(ID)).toBeNull();
    await images.keepUploaded(IMAGE + "x", IMAGE);
    expect(await reload().uploaded(IMAGE + "x")).toBeNull();
  });

  it("are saved only once when a change uses what was prepared", async () => {
    const id = await images.prepare(JPEG);
    expect(await reload().get(id)).not.toBeNull();
    expect(images.use(JPEG)).toBe(id);
    expect(images.isSafe).toBe(true);

    // The next change needs its own: this one leaves the disk with the first.
    const other = images.use(JPEG);
    expect(other).not.toBe(id);
    expect(images.isSafe).toBe(false);
    await vi.waitFor(() => expect(images.isSafe).toBe(true));
    expect(await reload().get(other)).not.toBeNull();

    const next = reload();
    expect(next.use((await next.get(id)) as Blob)).toBe(id);
  });

  it("stay visible in this tab after they have arrived", async () => {
    await images.put(ID, JPEG);
    await images.drop(ID);
    expect(await images.get(ID)).toBe(JPEG);
    expect(await reload().get(ID)).toBeNull();
  });

  it("have one address each", async () => {
    expect(images.url(ID)).toBeNull();
    await images.put(ID, JPEG);
    const url = images.url(ID);
    expect(url).toMatch(/^blob:/);
    expect(images.url(ID)).toBe(url);
    const revoke = vi.spyOn(URL, "revokeObjectURL");
    images.close();
    images.close();
    expect(revoke.mock.calls).toEqual([[url]]);
  });

  it("go after a day unless something needs them", async () => {
    const used = "01JGB10B000000000000000002";
    const fresh = "01JGB10B000000000000000003";
    await images.put(ID, JPEG);
    await images.put(used, JPEG);
    now += 1;
    await images.put(fresh, JPEG);
    now += DAY;
    await images.sweep((id) => id === used);
    const after = reload();
    expect(await after.get(ID)).toBeNull();
    expect(await after.get(used)).not.toBeNull();
    expect(await after.get(fresh)).not.toBeNull();
  });

  it("live as long as the tab when nothing can be stored", async () => {
    vi.spyOn(database, "transact").mockRejectedValue(new StorageError("full"));
    await images.put(ID, JPEG);
    expect(await images.get(ID)).toBe(JPEG);
    expect(await images.get(IMAGE)).toBeNull();
    await images.drop(ID);
    await images.sweep(() => false);
  });

  it("do not hide other errors", async () => {
    vi.spyOn(database, "transact").mockRejectedValue(new TypeError("bug"));
    await expect(images.drop(ID)).rejects.toThrow("bug");
  });
});

describe("sending a picture", () => {
  const attach = (blobId: string | null): Mutation =>
    change({ kind: "entry.image", groupId: G, entryId: "E", blobId });
  const client = () => ({
    uploadImage: vi.fn(async () => IMAGE),
    setEntryImage: vi.fn(async () => "set"),
    setGroupImage: vi.fn(async () => "group"),
    deleteEntryImage: vi.fn(async () => "deleted"),
    deleteGroupImage: vi.fn(async () => "deleted group"),
  });
  const run = (to: ReturnType<typeof client>, mutation: Mutation) =>
    send(to as unknown as ApiClient, mutation, images);

  it("uploads once, also when it has to be attached again", async () => {
    await images.put(ID, JPEG);
    const to = client();
    to.setEntryImage.mockRejectedValueOnce(new ApiError(0, "network"));
    await expect(run(to, attach(ID))).rejects.toMatchObject({ status: 0 });
    expect(await run(to, attach(ID))).toEqual({
      entry: { groupId: G, result: "set" },
    });
    expect(to.uploadImage).toHaveBeenCalledTimes(1);
    expect(to.setEntryImage).toHaveBeenLastCalledWith(G, "E", IMAGE);
  });

  it("uploads again when the upload has expired", async () => {
    await images.put(ID, JPEG);
    await images.keepUploaded(ID, "01JG0LD0000000000000000001");
    const to = client();
    to.setEntryImage.mockRejectedValueOnce(new ApiError(409, "image_missing"));
    await run(to, attach(ID));
    expect(to.uploadImage).toHaveBeenCalledWith(G, JPEG);
    expect(to.setEntryImage.mock.calls).toEqual([
      [G, "E", "01JG0LD0000000000000000001"],
      [G, "E", IMAGE],
    ]);
  });

  it("does not try for ever", async () => {
    await images.put(ID, JPEG);
    const to = client();
    to.setEntryImage.mockRejectedValue(new ApiError(409, "image_missing"));
    await expect(run(to, attach(ID))).rejects.toMatchObject({
      code: "image_missing",
    });
    await expect(run(to, attach(IMAGE + "x"))).rejects.toMatchObject({
      status: 409,
      code: "image_missing",
    });
    expect(to.uploadImage).toHaveBeenCalledTimes(1);
  });

  it("removes it, and works for a group as well", async () => {
    await images.put(ID, JPEG);
    const to = client();
    expect(await run(to, attach(null))).toEqual({
      entry: { groupId: G, result: "deleted" },
    });
    const group = (blobId: string | null) =>
      change({ kind: "group.image", groupId: G, blobId });
    expect(await run(to, group(ID))).toEqual({ group: "group" });
    expect(to.setGroupImage).toHaveBeenCalledWith(G, IMAGE);
    expect(await run(to, group(null))).toEqual({ group: "deleted group" });
  });
});
