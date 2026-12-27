import type {
  ApiClient,
  AppState,
  Entry,
  EntryId,
  EntryInput,
  Group,
  GroupId,
  GroupInput,
  GroupLinkPatch,
  GroupPatch,
  ImageId,
  IsoTime,
  MemberId,
  Mutation,
  NewEntry,
  NewMember,
  Profile,
  Ulid,
} from "../client";
import { now, setClock } from "../clock";
import { type Session, SESSION_KEY } from "../auth/session";
import { byNewest } from "../domain/entry";
import { LIMITS } from "../domain/limits";
import type { Backup } from "../export/backup";
import { loadMissingFaces, takeFacesFrom } from "../faces";
import { PUSH_MARK } from "../pushMemory";
import { keepRatesIn } from "../rateStore";
import { ulid } from "../ulid";
import { LocalImages } from "./blobs";
import {
  type Database,
  deleteDatabase,
  memoryDatabase,
  openDatabase,
  resilient,
  StorageError,
} from "./database";
import type { HttpPorts } from "./http";
import { forget, Journal, type JournalStorage } from "./journal";
import { blobOf, type QueueItem, type Step, stepOf } from "./queue";
import { handOver } from "./persist";
import { Reader } from "./reader";
import { ApiError, withRetry } from "./retry";
import { EMPTY_STATE, isoTime } from "./rules";
import { Store } from "./store";
import type { Channel } from "./tabs";
import type { TrialClient } from "./trial";

export type Mode = "cloud" | "trial" | "demo" | "none";

const CLOUD = "fairbuddy.cloud";
const TRIAL = "fairbuddy.trial";
export const MODE_KEY = "fairbuddy.mode";
export const DEMO_KEY = "fairbuddy.demo";
/** A photo that is removed is fetched first, for Undo. It is not sent before that, or until this time is over. */
const LOOK_AGAIN_MS = 10_000;
const PHOTO_HOLD_MS = 10_000;
const DAY_MS = 86_400_000;
/** So long the first page waits for the photos of this device at most. Then it starts with emoji. */
const PHOTOS_MS = 150;

export interface SyncStatus {
  /** "cloud" without a session: nobody is signed in and there is no trial either. */
  mode: Exclude<Mode, "none">;
  online: boolean;
  /** Time of the last read, for "This is from 14:32". */
  syncedAt: IsoTime | null;
  queue: QueueItem[];
  /** "memory": the browser does not save anything, so all is gone when the tab is closed. */
  storage: "ok" | "memory";
}
export interface HomeStatus {
  status: "loading" | "ready" | "failed";
}
export interface GroupStatus {
  status: "loading" | "ready" | "missing" | "failed";
  group: Group | null;
  /** Newest date first, own unsent changes included. */
  entries: Entry[];
  /** False while older entries are still on their way. */
  complete: boolean;
}
/** `undo` is null when there is no way back; the message then has no Undo. */
export interface Done {
  undo: (() => void) | null;
}

export interface AppPorts {
  session: Session | null;
  createCloud(ports: Omit<HttpPorts, "baseUrl">): Promise<ApiClient>;
  local: JournalStorage;
  tab: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** The query of the first address. */
  search: string;
  isOnline(): boolean;
  now(): number;
  exclusive: <R>(run: () => Promise<R>) => Promise<R>;
  channel: Channel;
  /** Asks the browser not to clear the storage. */
  persist(): void;
  /** Loads the page again, with the newest version there is. */
  reload(): void;
  /** Reads a picture from its address. */
  download(url: string): Promise<Blob>;
  /** Ends the notifications on this device. */
  endPush(): Promise<void>;
}

/** Everything that belongs to one account, to the trial or to the example. */
interface Engine {
  mode: Exclude<Mode, "none">;
  /** Knows the pictures of this device too. */
  client: ApiClient;
  store: Store;
  reader: Reader;
  images: LocalImages;
  /** Drafts, rates and what else is remembered. */
  data(): Database;
  /** Whose data it is. Null until the first request has told. */
  owner: string | null;
  loadImage(group: GroupId, image: ImageId): Promise<Blob>;
  /** Stops it. The database stays open for whoever takes over. */
  stop(): Promise<Database>;
}

const NO_ITEMS: QueueItem[] = [];
const LOADING: GroupStatus = {
  status: "loading",
  group: null,
  entries: [],
  complete: false,
};

const BROKEN: GroupStatus = { ...LOADING, status: "failed" };

function toApiError(error: unknown): unknown {
  if (!(error instanceof Error) || error.name !== "AuthError") return error;
  const { code } = error as Error & { code: string };
  return code === "sessionEnded"
    ? new ApiError(401, "unauthorized")
    : new ApiError(0, "network");
}

function newestFirst(entries: Record<EntryId, Entry>): Entry[] {
  return Object.values(entries).sort(byNewest);
}

type Plain<M> = M extends Mutation ? Omit<M, "id" | "scope"> : never;

function mutationOf(scope: GroupId | "me", plain: Plain<Mutation>): Mutation {
  return { ...plain, id: ulid(), scope };
}

/** One per tab. The screens read from it and act through it; `hooks/data.tsx` connects it to React. */
export class App {
  private engine: Engine | null = null;
  private mode: Mode = "none";
  private starting: Promise<void> | null = null;
  /** Rises with every change of mode, so that a start that was overtaken gives up. */
  private turn = 0;
  private isDemo = false;
  private isTrial = false;
  private isReached = true;
  private again: ReturnType<typeof setTimeout> | undefined;
  private isBlocked = false;
  /** The data of this mode could not be opened. */
  private isBroken = false;
  private readonly listeners = new Set<() => void>();
  private readonly resources = new Set<() => void>();
  private readonly groups = new Map<GroupId, GroupStatus>();
  private sync: SyncStatus | null = null;
  private isSyncOld = true;
  private home: HomeStatus = { status: "loading" };
  private shown: { state: AppState; decorated: AppState } | null = null;
  private trialGroups: Group[] = [];
  /** Photos of groups that are on their way, and addresses that were tried already. */
  private readonly asked = new Set<string>();
  /** Groups with their photo, so that each stays the same object as long as nothing of it changes. */
  private readonly withPhoto = new WeakMap<Group, Group>();

  constructor(private readonly ports: AppPorts) {
    this.isDemo =
      new URLSearchParams(ports.search).get("demo") === "1" ||
      this.read(ports.tab, DEMO_KEY) === "1";
    if (this.isDemo) this.write(ports.tab, DEMO_KEY, "1");
    this.isTrial = this.read(ports.local, MODE_KEY) === "trial";
  }

  // ------------------------------------------------------------- life cycle

  /** Opens what this tab was left with. */
  start(): Promise<void> {
    const { session, channel } = this.ports;
    session?.subscribe(() => void this.update());
    session?.onSignOut(() => void this.signedOut());
    channel.listen(() => void this.changedElsewhere());
    return this.update();
  }

  private modeNow(): Mode {
    if (this.isDemo) return "demo";
    const status = this.ports.session?.getState().status;
    if (status === "signed-in") return "cloud";
    return this.isTrial ? "trial" : "none";
  }

  /** Follows the session and the choices of the person. */
  private update(): Promise<void> {
    const mode = this.modeNow();
    const user = this.ports.session?.getState().user ?? null;
    const { engine } = this;
    const isOther =
      mode === "cloud" && engine?.owner && user && engine.owner !== user;
    if (mode === this.mode && !isOther) {
      return this.starting ?? Promise.resolve();
    }
    this.mode = mode;
    this.notify();
    if (mode === "none") {
      // Signed out by the server: what is not sent waits for the same person to come back.
      if (engine && engine.mode !== "cloud") return this.replace(null);
      return Promise.resolve();
    }
    const canResume =
      mode === "cloud" &&
      engine?.mode === "cloud" &&
      !isOther &&
      (engine.data().kind === "disk") === this.isStaying();
    if (canResume) {
      engine.store.resume();
      return engine.reader.all(true);
    }
    return this.replace(mode);
  }

  private isStaying(): boolean {
    return this.ports.session?.getState().stays ?? false;
  }

  private replace(mode: Engine["mode"] | null): Promise<void> {
    const turn = (this.turn += 1);
    const old = this.engine;
    this.engine = null;
    takeFacesFrom(null);
    this.isBroken = false;
    this.groups.clear();
    this.notify();
    this.starting = (this.starting ?? Promise.resolve()).then(async () => {
      if (!mode || turn !== this.turn) return close(old);
      try {
        const next = await this.build(mode, old);
        try {
          await this.prepare(next);
        } catch (error) {
          await close(next);
          throw error;
        }
        if (turn !== this.turn) return await close(next);
        this.show(next);
      } catch {
        // For example a part of the app that could not be loaded.
        if (turn !== this.turn) return;
        this.isBroken = true;
        this.notify();
      }
    });
    return this.starting;
  }

  private build(mode: Engine["mode"], old: Engine | null): Promise<Engine> {
    if (mode === "cloud") return this.buildCloud(old);
    return mode === "demo" ? this.buildDemo(old) : this.buildTrial(old);
  }

  /** Reads what this device has. All of it appears at once then. */
  private async prepare({ store, images }: Engine): Promise<void> {
    await store.sync();
    await store.recover();
    await this.loadImages(store, images);
  }

  private show(engine: Engine): void {
    this.engine = engine;
    const follow = () => {
      this.notify();
      void this.loadGroupPhotos(engine);
    };
    engine.store.subscribe(follow);
    const data = () => engine.data();
    keepRatesIn({
      get: (key) =>
        data().transact(["kv"], (transaction) => transaction.get("kv", key)),
      set: (key, value) =>
        data().transact(["kv"], async (transaction) =>
          transaction.put("kv", key, value),
        ),
    });
    takeFacesFrom({
      url: (id) => engine.images.url(id),
      load: (ids, onFound) => this.loadFaces(engine, ids, onFound),
    });
    follow();
    void engine.store.flush();
    void this.readFirst(engine);
  }

  /** From this device, else from the server: a photo keeps its id, so it is loaded once. */
  private async loadFaces(
    { client, images }: Engine,
    ids: ImageId[],
    onFound: () => void,
  ): Promise<void> {
    const kept = await images.getAll(ids);
    onFound();
    const missing = ids.filter((_, index) => !kept[index]);
    const load = async ([id, url]: [ImageId, string]) => {
      await this.fetchImage(images, id, url);
      onFound();
    };
    for (let start = 0; start < missing.length; start += LIMITS.faces) {
      const some = missing.slice(start, start + LIMITS.faces);
      const { urls } = await client.getFaces(some);
      await Promise.allSettled(Object.entries(urls).map(load));
    }
  }

  /** The address of a group photo is another one in every answer. By its id it is loaded once, like that of a person. */
  private async loadGroupPhotos({ store, images }: Engine): Promise<void> {
    const load = async ({ imageId, imageUrl }: Group) => {
      if (!imageId || !imageUrl || images.url(imageId)) return;
      if (this.asked.has(imageId) || this.asked.has(imageUrl)) return;
      this.asked.add(imageId).add(imageUrl);
      try {
        if (!(await images.get(imageId))) {
          await this.fetchImage(images, imageId, imageUrl);
        }
        this.shown = null;
        this.notify();
      } catch {
        // The emoji stays until the next answer brings another address.
      }
      this.asked.delete(imageId);
    };
    await Promise.all(Object.values(store.get().groups).map(load));
  }

  private async fetchImage(images: LocalImages, id: ImageId, url: string) {
    const { download } = this.ports;
    await images.put(id, await download(url).catch(() => download(url)));
  }

  private async readFirst(engine: Engine): Promise<void> {
    await this.sweepImages(engine);
    // With the open group first: often only one instance of the server is warm, and what is on the screen should get it.
    await engine.reader.all();
    if (engine.mode === "cloud") await this.lookForTrial(engine);
  }

  /** Pictures that are not sent yet can be shown only from here. Photos that are here should not begin as emoji. */
  private async loadImages(store: Store, images: LocalImages): Promise<void> {
    const waiting = store
      .getStored()
      .queue.flatMap(({ mutation }) => blobOf(mutation) ?? []);
    const photos = images.getAll(photosIn(store.get()));
    const enough = new Promise((resolve) => setTimeout(resolve, PHOTOS_MS));
    await Promise.all([images.getAll(waiting), Promise.race([photos, enough])]);
  }

  // ---------------------------------------------------------------- engines

  private createEngine(
    parts: Pick<Engine, "mode" | "client" | "loadImage" | "owner"> & {
      database: Database;
      /** Where drafts and pictures are, when that is not `database`. */
      data?: Database;
      /** What the keys of the journal start with; none when nothing may stay on this device. */
      journal?: () => string | null;
      onStop?: () => void;
    },
  ): Engine {
    const { mode, client, database, data, owner, loadImage, onStop } = parts;
    const { now, exclusive, channel, local } = this.ports;
    const images = new LocalImages(data ?? database);
    // Tabs that share a database read what is new from it. The others have to ask.
    const isShared = database.kind === "disk";
    const post = () => mode !== "demo" && channel.post({ type: "changed" });
    const store: Store = new Store({
      client,
      database,
      blobs: images,
      journal: parts.journal ? new Journal(local, parts.journal) : null,
      now,
      exclusive: mode === "cloud" ? exclusive : (run) => run(),
      announce: () => void (isShared && post()),
      sent: (scopes) => {
        if (!isShared) post();
        void reader.after(scopes);
        this.reloadResources();
      },
    });
    const reader = new Reader(
      store,
      client,
      now,
      () => this.notify(),
      ({ id, activityCount }) => this.linkGroup(id, { seen: activityCount }),
    );
    return {
      mode,
      client: withLocalPictures(client, images, loadImage),
      store,
      reader,
      images,
      owner,
      loadImage,
      data: () => data ?? store.data,
      stop: async () => {
        reader.close();
        const rest = await store.release();
        images.close();
        onStop?.();
        return data ?? rest;
      },
    };
  }

  private async openDisk(name: string) {
    try {
      return await openDatabase(name, (why) => {
        if (why === "deleted") void this.deletedElsewhere();
        else this.ports.reload();
      });
    } catch (error) {
      if (!(error instanceof StorageError)) throw error;
      this.isBlocked = true;
      return memoryDatabase();
    }
  }

  private async buildCloud(old: Engine | null): Promise<Engine> {
    const { session, createCloud, now, download } = this.ports;
    if (!session) throw new Error("no sign-in in this build");
    this.isBlocked = false;
    const user = session.getState().user;
    const database = this.isStaying()
      ? await this.openAccount(user, old)
      : await this.openForThisVisit(user, old);
    const owner = user ?? (await this.ownerOf(database));
    const client = untilDeleted(
      await createCloud({
        now,
        getToken: (refused) => this.getToken(engine, refused),
        onReach: (isReached) => this.reached(isReached),
      }),
      () => void this.signedOut(),
    );
    const engine: Engine = this.createEngine({
      mode: "cloud",
      database,
      owner,
      ...(this.isStaying() && {
        journal: () => engine.owner && `${CLOUD}:${engine.owner}:`,
      }),
      client,
      loadImage: async (group, image) => {
        const { url } = await client.getImageUrl(group, image);
        return download(url);
      },
    });
    if (user) await this.keepOwner(database, user);
    return engine;
  }

  private keepOwner(database: Database, owner: string): Promise<void> {
    return database.transact(["kv"], async (transaction) =>
      transaction.put("kv", "owner", owner),
    );
  }

  private async ownerOf(database: Database): Promise<string | null> {
    const owner = await database.transact(["kv"], (transaction) =>
      transaction.get<string>("kv", "owner"),
    );
    return owner ?? null;
  }

  /** What an engine of the same person still holds moves along, above all what was not sent. */
  private async takeOver(
    old: Engine | null,
    user: string | null,
    into: Database,
  ): Promise<Database> {
    if (!old) return into;
    const isMine = old.mode === "cloud" && old.owner === user && user !== null;
    const data = await old.stop();
    if (!isMine) {
      data.close();
      return into;
    }
    try {
      await handOver(data, into);
      data.close();
      return into;
    } catch {
      into.close();
      return data;
    }
  }

  /** "Stay signed in" is on: the data of this person, and of nobody else, stays on the device. */
  private async openAccount(
    user: string | null,
    old: Engine | null,
  ): Promise<Database> {
    const open = () => this.openDisk(CLOUD);
    let database = await open();
    const owner = await this.ownerOf(database);
    if (owner && user && owner !== user) {
      database.close();
      await this.erase(CLOUD);
      database = await open();
    }
    return this.takeOver(old, user, database);
  }

  /** "Stay signed in" is off: nothing is stored, and what is left from an earlier session leaves the disk. */
  private async openForThisVisit(
    user: string | null,
    old: Engine | null,
  ): Promise<Database> {
    const memory = await this.takeOver(old, user, memoryDatabase());
    // Somebody stays signed in in another tab: that data is not ours to delete.
    if (this.read(this.ports.local, SESSION_KEY)) return memory;
    try {
      const disk = await openDatabase(CLOUD);
      if (user && (await this.ownerOf(disk)) === user) {
        await handOver(disk, memory);
      }
      disk.close();
    } catch (error) {
      if (!(error instanceof StorageError)) throw error;
    }
    await this.erase(CLOUD);
    return memory;
  }

  private async getToken(engine: Engine, refused?: string): Promise<string> {
    const session = this.ports.session as Session;
    try {
      let token = await session.getAccessToken();
      if (token === refused) token = await session.getAccessToken(true);
      const { user } = session.getState();
      if (user && !engine.owner) {
        engine.owner = user;
        await this.keepOwner(engine.data(), user);
      }
      if (engine.owner === user) return token;
    } catch (error) {
      const reason = toApiError(error);
      // No request follows that could tell.
      if (reason instanceof ApiError && reason.status === 0) {
        this.reached(false);
      }
      throw reason;
    }
    // Somebody else has signed in in another tab. Nothing of this account may be sent in their name.
    void this.update();
    throw new ApiError(401, "unauthorized");
  }

  private async buildTrial(old: Engine | null): Promise<Engine> {
    (await old?.stop())?.close();
    this.isBlocked = false;
    const { createTrialApi } = await import("./trial");
    const disk = await this.openDisk(TRIAL);
    const data = resilient(disk, () => {
      this.isBlocked = true;
      this.notify();
    });
    return this.createTrialEngine("trial", createTrialApi(data), data);
  }

  private async buildDemo(old: Engine | null): Promise<Engine> {
    (await old?.stop())?.close();
    this.isBlocked = false;
    const [{ createTrialApi }, demo] = await Promise.all([
      import("./trial"),
      import("../demo"),
    ]);
    const data = memoryDatabase();
    setClock(demo.demoClock);
    await demo.fillDemo(data);
    const client = createTrialApi(data, demo.demoOptions);
    return this.createTrialEngine("demo", client, data);
  }

  private createTrialEngine(
    mode: "trial" | "demo",
    client: TrialClient,
    data: Database,
  ): Engine {
    return this.createEngine({
      mode,
      client,
      database: memoryDatabase(),
      data,
      owner: null,
      ...(mode === "trial" && { journal: () => `${TRIAL}:` }),
      loadImage: async (_group, image) => {
        const jpeg = await client.getImage(image);
        if (!jpeg) throw new ApiError(404, "not_found");
        return jpeg;
      },
      onStop: () => {
        client.close();
        if (mode === "demo") setClock(null);
      },
    });
  }

  /** Another tab has signed out, signed in as somebody else, or ended the trial. */
  private async deletedElsewhere(): Promise<void> {
    const { session, local } = this.ports;
    this.isTrial = this.read(local, MODE_KEY) === "trial";
    this.mode = "none";
    void this.replace(null);
    if (session && this.isStaying()) {
      if (!this.read(local, SESSION_KEY)) return this.signedOut();
      // Tells who is signed in now, or data of two people would push each other out.
      await session.getAccessToken(true).catch(() => undefined);
    }
    await this.update();
  }

  // ------------------------------------------------------------ connection

  private reached(isReached: boolean): void {
    if (isReached) clearTimeout(this.again);
    else this.lookAgain();
    if (this.isReached === isReached) return;
    this.isReached = isReached;
    this.notify();
    if (!isReached) return;
    void this.engine?.store.flush(true);
    this.reloadResources();
  }

  /** One lost answer must not leave the app offline until somebody does something. Failing again starts this anew. */
  private lookAgain(): void {
    clearTimeout(this.again);
    this.again = setTimeout(() => {
      if (this.ports.isOnline()) void this.engine?.reader.home(true);
    }, LOOK_AGAIN_MS);
  }

  private async changedElsewhere(): Promise<void> {
    const { engine } = this;
    if (!engine || engine.mode === "demo") return;
    await engine.store.changedElsewhere();
    if (engine.data().kind === "memory" || engine.mode === "trial") {
      await engine.reader.all(true);
    }
    this.reloadResources();
  }

  /** Back online, or back on this page. */
  async refresh(): Promise<void> {
    this.notify();
    const { engine } = this;
    if (!engine) return;
    await engine.store.recover();
    // Only an answer tells that the server is there again, so what is fresh is read as well.
    const isBack = this.ports.isOnline() && !this.isReached;
    await Promise.all([engine.store.flush(true), engine.reader.all(isBack)]);
    loadMissingFaces();
  }

  /** Whether closing the tab now would lose something. */
  hasUnsaved(): boolean {
    const { engine } = this;
    if (!engine || engine.mode === "demo") return false;
    const { store, images } = engine;
    const isSaved =
      engine.data().kind === "disk" && store.isSafe && images.isSafe;
    return (
      !isSaved && store.getItems().some(({ kind }) => kind !== "group.link")
    );
  }

  // ---------------------------------------------------------------- reading

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  private notify(): void {
    this.isSyncOld = true;
    this.listeners.forEach((listener) => listener());
  }

  getMode = (): Mode => this.modeNow();

  /** The same object until something changes. */
  getState = (): AppState => {
    const state = this.engine?.store.get() ?? EMPTY_STATE;
    if (this.shown?.state !== state) {
      this.shown = { state, decorated: this.withLocalImages(state) };
    }
    return this.shown.decorated;
  };

  /** Only from this device: the address in an answer is for loading the photo, and it expires. */
  private withLocalImages(state: AppState): AppState {
    const images = this.engine?.images;
    const local = Object.entries(state.groups).map(([id, group]) => {
      const { imageId } = group;
      if (!imageId) return [id, group];
      const imageUrl = images?.url(imageId) ?? null;
      const known = this.withPhoto.get(group);
      if (known?.imageUrl === imageUrl) return [id, known];
      const next = { ...group, imageUrl };
      this.withPhoto.set(group, next);
      return [id, next];
    });
    return { ...state, groups: Object.fromEntries(local) };
  }

  /** The same object until something of it changes: much on a page follows it, and most news is not about it. */
  getSync = (): SyncStatus => {
    if (this.sync && !this.isSyncOld) return this.sync;
    this.isSyncOld = false;
    const { engine } = this;
    const now = this.modeNow();
    const mode = now === "none" ? "cloud" : now;
    const next: SyncStatus = {
      mode,
      online: mode !== "cloud" || (this.ports.isOnline() && this.isReached),
      syncedAt: engine?.store.getStored().syncedAt ?? null,
      queue: engine?.store.getItems() ?? NO_ITEMS,
      storage:
        this.isBlocked || isLost(engine, this.isStaying()) ? "memory" : "ok",
    };
    const last = this.sync;
    const keys = Object.keys(next) as (keyof SyncStatus)[];
    if (last && keys.every((key) => last[key] === next[key])) return last;
    return (this.sync = next);
  };

  getHome = (): HomeStatus => {
    const { engine } = this;
    const status = !engine
      ? this.isBroken
        ? "failed"
        : "loading"
      : engine.store.getStored().hasHome
        ? "ready"
        : engine.reader.error("home")
          ? "failed"
          : "loading";
    if (status !== this.home.status) this.home = { status };
    return this.home;
  };

  getGroup = (id: GroupId): GroupStatus => {
    const { engine } = this;
    if (!engine) return this.isBroken ? BROKEN : LOADING;
    const { groups, entries: all } = this.getState();
    const { cursors, queue } = engine.store.getStored();
    const group = groups[id] ?? null;
    const error = engine.reader.error(id);
    const isNew = queue.some(
      ({ mutation }) =>
        mutation.kind === "group.create" && mutation.scope === id,
    );
    const complete = isNew || id in cursors || group?.entryCount === 0;
    const known = all[id];
    const hasEntries =
      complete || (known !== undefined && Object.keys(known).length > 0);
    const status =
      group && hasEntries
        ? "ready"
        : error?.status === 404
          ? "missing"
          : error
            ? "failed"
            : "loading";
    const last = this.groups.get(id);
    const isSame =
      last?.status === status &&
      last.group === group &&
      last.complete === complete &&
      this.entriesOf.get(id) === known;
    if (isSame) return last;
    const entries =
      last && this.entriesOf.get(id) === known
        ? last.entries
        : newestFirst(known ?? {});
    const next = { status, group, entries, complete } as const;
    this.groups.set(id, next);
    this.entriesOf.set(id, known);
    return next;
  };
  /** What the sorted list of a group was made from. */
  private readonly entriesOf = new Map<
    GroupId,
    Record<EntryId, Entry> | undefined
  >();

  /** Keeps a group up to date while it is on the screen, also when the mode changes. */
  openGroup(id: GroupId): () => void {
    let close: (() => void) | undefined;
    let opened: Engine | null = null;
    const follow = () => {
      if (this.engine === opened) return;
      opened = this.engine;
      close = opened?.reader.open(id);
    };
    const unsubscribe = this.subscribe(follow);
    follow();
    return () => {
      unsubscribe();
      close?.();
    };
  }

  /** Resolves when the answer is there, or why there is none is known. */
  retryHome = async (): Promise<void> => {
    if (this.isBroken) this.startAgain();
    else await this.engine?.reader.home(true);
  };
  retryGroup = (id: GroupId): void => {
    if (this.isBroken) this.startAgain();
    else void this.engine?.reader.group(id, true);
  };

  /** By itself nothing would read again what was read a moment ago. */
  readNews(id: GroupId): void {
    this.retryGroup(id);
    this.reloadResources();
  }

  private startAgain(): void {
    this.mode = "none";
    void this.update();
  }

  /** For what is never kept: waits for the client and calls `reload` when something was sent or came back. */
  onResources(reload: () => void): () => void {
    this.resources.add(reload);
    return () => void this.resources.delete(reload);
  }

  private reloadResources(): void {
    this.resources.forEach((reload) => reload());
    loadMissingFaces();
  }

  /** Null while the data of this mode is being opened. */
  getClient = (): ApiClient | null => this.engine?.client ?? null;

  // ------------------------------------------------- drafts and small things

  async readLocal<V>(store: "drafts" | "kv", key: string): Promise<V | null> {
    const found = await this.useLocal((data) =>
      data.transact([store], (transaction) => transaction.get<V>(store, key)),
    );
    return found ?? null;
  }

  async writeLocal(
    store: "drafts" | "kv",
    key: string,
    value: unknown,
  ): Promise<void> {
    await this.useLocal((data) =>
      data.transact([store], async (transaction) => {
        if (value === null) transaction.remove(store, key);
        else transaction.put(store, key, value);
      }),
    );
  }

  /** What is only convenient must not get in the way when it cannot be saved. */
  private async useLocal<R>(run: (data: Database) => Promise<R>) {
    try {
      return this.engine && (await run(this.engine.data()));
    } catch {
      return null;
    }
  }

  /** Keeps a picture on the device until an entry with it is saved. */
  async keepImage(jpeg: Blob): Promise<Ulid> {
    return this.engine?.images.prepare(jpeg) ?? ulid();
  }

  readImage(id: Ulid): Promise<Blob | null> {
    return this.engine?.images.get(id) ?? Promise.resolve(null);
  }

  private async sweepImages({ store, images, data }: Engine): Promise<void> {
    const drafts = await data().transact(["drafts"], (transaction) =>
      transaction.all("drafts"),
    );
    const photos = photosIn(store.get());
    const used = JSON.stringify([drafts, store.getStored().queue, photos]);
    await images.sweep((id) => used.includes(id));
  }

  // ---------------------------------------------------------------- actions

  private running(): Engine {
    if (!this.engine) throw new ApiError(401, "unauthorized");
    return this.engine;
  }

  /** Shows a change at once and sends it. */
  private act(
    mutations: Mutation[],
    { steps = mutations, notBefore = 0 } = {},
  ): Done {
    const { store } = this.running();
    const view = store.get();
    const back = steps.map((mutation) => stepOf(view, mutation));
    store.dispatch(mutations, notBefore);
    const possible = back.filter((step): step is Step => step !== null);
    if (possible.length === 0) return { undo: null };
    let isUndone = false;
    return {
      undo: () => {
        if (isUndone) return; // a second tap
        isUndone = true;
        store.undo(
          possible.map((step) => ({
            ...step,
            inverse: { ...step.inverse, id: ulid() },
          })),
        );
      },
    };
  }

  putProfile(profile: Profile): Done {
    return this.act([mutationOf("me", { kind: "profile.put", profile })]);
  }

  createGroup(group: GroupInput): Done {
    this.keepStorage();
    return this.act([mutationOf(group.id, { kind: "group.create", group })]);
  }

  updateGroup(id: GroupId, patch: Omit<GroupPatch, "version">): Done {
    const version = this.getState().groups[id]?.version ?? 1;
    return this.act([
      mutationOf(id, {
        kind: "group.update",
        groupId: id,
        patch: { ...patch, version },
      }),
    ]);
  }

  linkGroup(id: GroupId, patch: GroupLinkPatch): Done {
    return this.act([
      mutationOf(id, { kind: "group.link", groupId: id, patch }),
    ]);
  }

  addMember(id: GroupId, member: NewMember): Done {
    return this.act([
      mutationOf(id, { kind: "member.add", groupId: id, member }),
    ]);
  }

  renameMember(id: GroupId, memberId: MemberId, name: string): Done {
    return this.act([
      mutationOf(id, { kind: "member.rename", groupId: id, memberId, name }),
    ]);
  }

  createEntry(id: GroupId, entry: NewEntry, photo?: Blob): Done {
    this.keepStorage();
    const create = mutationOf(id, {
      kind: "entry.create",
      groupId: id,
      entry: {
        ...entry,
        baseCurrency: this.getState().groups[id]?.currency,
      },
    });
    if (!photo) return this.act([create]);
    const blobId = this.running().images.use(photo);
    const attach = mutationOf(id, {
      kind: "entry.image",
      groupId: id,
      entryId: entry.id,
      blobId,
    });
    return this.act([create, attach], { steps: [create] });
  }

  /** With `version`, somebody else's change since that version is not overwritten but becomes a conflict. */
  updateEntry(
    id: GroupId,
    entryId: EntryId,
    input: EntryInput & { version?: number },
  ): Done {
    const held = this.getState().entries[id]?.[entryId];
    const version = input.version ?? held?.version ?? 1;
    return this.act([
      mutationOf(id, {
        kind: "entry.update",
        groupId: id,
        entryId,
        update: { ...input, version },
      }),
    ]);
  }

  deleteEntries(id: GroupId, entries: EntryId[]): Done {
    const held = this.getState().entries[id] ?? {};
    return this.act(
      entries.map((entryId) =>
        mutationOf(id, {
          kind: "entry.delete",
          groupId: id,
          entryId,
          version: held[entryId]?.version ?? 1,
        }),
      ),
    );
  }

  restoreEntry(id: GroupId, entry: Entry): Done {
    return this.act([
      mutationOf(id, { kind: "entry.restore", groupId: id, entry }),
    ]);
  }

  confirmEntry(id: GroupId, entryId: EntryId): Done {
    return this.act([
      mutationOf(id, { kind: "entry.confirm", groupId: id, entryId }),
    ]);
  }

  setEntryImage(id: GroupId, entryId: EntryId, jpeg: Blob | null): Done {
    const old = this.getState().entries[id]?.[entryId]?.imageId ?? null;
    return this.setImage(id, old, jpeg, (blobId) => ({
      kind: "entry.image",
      groupId: id,
      entryId,
      blobId,
    }));
  }

  setGroupImage(id: GroupId, jpeg: Blob | null): Done {
    const old = this.getState().groups[id]?.imageId ?? null;
    return this.setImage(id, old, jpeg, (blobId) => ({
      kind: "group.image",
      groupId: id,
      blobId,
    }));
  }

  /** The server deletes the old picture, so it is fetched before, under its own id, where Undo looks for it. */
  private setImage(
    group: GroupId,
    old: ImageId | null,
    jpeg: Blob | null,
    change: (blobId: Ulid | null) => Plain<Mutation>,
  ): Done {
    const { store, images, loadImage } = this.running();
    const blobId = jpeg && images.use(jpeg);
    const mutation = mutationOf(group, change(blobId));
    if (!old) return this.act([mutation]);
    const notBefore = this.ports.now() + PHOTO_HOLD_MS;
    const done = this.act([mutation], { notBefore });
    images
      .get(old)
      .then((kept) => kept ?? loadImage(group, old))
      .then((kept) => images.put(old, kept))
      .then(() => store.sendNow(mutation.id))
      .catch(() => undefined); // Undo still works until it is sent
    return done;
  }

  private keepStorage(): void {
    if (this.mode === "trial") this.ports.persist();
  }

  retry = (item: Ulid): void => this.running().store.retry(item);
  discard = (item: Ulid): void => this.running().store.discard(item);
  keepMine = (item: Ulid): void => this.running().store.keepMine(item, ulid());

  /** A call that waits for its answer. What was changed before it is sent first. */
  async run<R>(
    call: (client: ApiClient) => Promise<R>,
    touches?: GroupId,
  ): Promise<R> {
    const { store, reader, client, mode } = this.running();
    await store.settled(touches);
    const result = await withRetry(
      () => call(repeatable(client)),
      ({ status }) => status === 429 || status === 503,
    );
    store.writes += 1;
    await reader.after([touches ?? "me"]);
    if (touches && !(touches in store.get().groups)) await reader.home(true);
    if (mode === "trial") this.ports.channel.post({ type: "changed" });
    this.reloadResources();
    return result;
  }

  async exportAll(ids?: GroupId[]): Promise<Backup> {
    const { store, client } = this.running();
    await store.settled();
    const { exportGroups } = await import("./move");
    return exportGroups(client, ids);
  }

  // ------------------------------------------------------------- the modes

  /** Own groups of the trial that wait for "Move them to your account?" */
  getTrialGroups = (): Group[] => this.trialGroups;

  private async openTrial(): Promise<{ client: TrialClient; data: Database }> {
    const { createTrialApi } = await import("./trial");
    const data = await openDatabase(TRIAL);
    return { client: createTrialApi(data), data };
  }

  private async lookForTrial(engine: Engine): Promise<void> {
    if (!this.isTrial) return;
    try {
      const { client, data } = await this.openTrial();
      const { groups } = await client.getHome();
      client.close();
      data.close();
      if (this.engine !== engine) return;
      if (groups.length === 0) return void (await this.forgetTrial());
      this.trialGroups = groups;
      this.notify();
    } catch (error) {
      if (!(error instanceof StorageError)) throw error;
    }
  }

  async moveTrialGroups(
    onProgress: (done: number, all: number) => void,
  ): Promise<void> {
    const { client, store, reader } = this.running();
    await store.settled();
    const { moveTrial } = await import("./move");
    const trial = await this.openTrial();
    try {
      await moveTrial(trial.client, retrying(client), onProgress);
    } finally {
      trial.client.close();
      trial.data.close();
      store.writes += 1;
      await reader.all(true);
    }
    await this.forgetTrial();
  }

  private async forgetTrial(): Promise<void> {
    this.isTrial = false;
    this.trialGroups = [];
    this.write(this.ports.local, MODE_KEY, null);
    await this.erase(TRIAL);
    this.notify();
  }

  startTrial(): void {
    this.isTrial = true;
    this.isDemo = false;
    this.write(this.ports.local, MODE_KEY, "trial");
    this.write(this.ports.tab, DEMO_KEY, null);
    void this.update();
  }

  /** Deletes everything the trial has saved on this device. */
  async endTrial(): Promise<void> {
    if (this.mode === "trial") {
      this.isTrial = false;
      this.mode = "none";
      await this.replace(null);
    }
    await this.forgetTrial();
    await this.update();
  }

  /** Nothing of the account stays on this device. */
  async signedOut(): Promise<void> {
    const { session } = this.ports;
    const pushEnded = this.endPush();
    if (session?.getState().status === "signed-in") await session.signOut();
    if (this.engine?.mode === "cloud") {
      this.mode = "none";
      void this.replace(null);
    }
    await this.starting;
    await this.erase(CLOUD);
    // The caller goes to a fresh page, which would cut it off.
    await pushEnded;
    await this.update();
  }

  // ---------------------------------------------------------------- storage

  /**
   * Whoever has this device next must not read the notifications. The mark goes first: without it the next start ends
   * what is cut off here.
   */
  private endPush(): Promise<void> {
    const { local, endPush } = this.ports;
    if (this.read(local, PUSH_MARK)) {
      this.write(local, PUSH_MARK, null);
      this.pushEnded = endPush().catch(() => undefined);
    }
    return this.pushEnded;
  }
  /** The session tells of a sign-out first, and whoever has asked for it waits for the same end. */
  private pushEnded = Promise.resolve();

  private async erase(name: string): Promise<void> {
    if (name === CLOUD) void this.endPush();
    await deleteDatabase(name);
    forget(this.ports.local, `${name}:`);
  }

  private read(storage: AppPorts["tab"], key: string): string | null {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }

  private write(
    storage: AppPorts["tab"],
    key: string,
    value: string | null,
  ): void {
    try {
      if (value === null) storage.removeItem(key);
      else storage.setItem(key, value);
    } catch {
      // Blocked: the choice lasts until the tab is closed.
    }
  }
}

/** The photos of all groups and of everybody in them, each once. */
function photosIn({ profile, groups }: AppState): ImageId[] {
  const shown = Object.values(groups).flatMap((group) => [
    group,
    ...group.members,
  ]);
  const all = [profile, ...shown].flatMap((one) => one?.imageId ?? []);
  return [...new Set(all)];
}

async function close(engine: Engine | null): Promise<void> {
  (await engine?.stop())?.close();
}

/** Each picture is loaded once, and not at all if it is still on its way or was just sent. */
function withLocalPictures(
  client: ApiClient,
  images: LocalImages,
  loadImage: Engine["loadImage"],
): ApiClient {
  return {
    ...client,
    getImageUrl: async (group, image) => {
      const jpeg = (await images.get(image)) ?? (await loadImage(group, image));
      const url = images.show(image, jpeg);
      return { url, expiresAt: isoTime(now() + DAY_MS) };
    },
    uploadProfileImage: async (jpeg) => {
      const image = await client.uploadProfileImage(jpeg);
      // A trial has kept it already.
      if (!(await images.get(image))) await images.put(image, jpeg);
      return image;
    },
  };
}

/** Tells when the account is gone, whether it was deleted here or on another device. */
function untilDeleted(client: ApiClient, onGone: () => void): ApiClient {
  const watched = wrapped(client, async (call) => {
    try {
      return await call();
    } catch (error) {
      if (error instanceof ApiError && error.status === 410) onGone();
      throw error;
    }
  });
  const deleteAccount = async () => {
    await watched.deleteAccount();
    onGone();
  };
  return { ...watched, deleteAccount };
}

/** The disk has failed since the account was opened. */
function isLost(engine: Engine | null, isStaying: boolean): boolean {
  return (
    engine?.mode === "cloud" && isStaying && engine.data().kind === "memory"
  );
}

function ignore<R>(status: number, result: R) {
  return (error: unknown): R => {
    if (error instanceof ApiError && error.status === status) return result;
    throw error;
  };
}

/** After a lost answer a call is repeated. Being gone then means that it has worked. */
function repeatable(client: ApiClient): ApiClient {
  return {
    ...client,
    deleteGroup: (group, version) =>
      client.deleteGroup(group, version).catch(ignore(404, undefined)),
    removeMember: (group, member) =>
      client.removeMember(group, member).catch(ignore(404, null)),
    deleteAccount: () => client.deleteAccount().catch(ignore(410, undefined)),
  };
}

/** The same client with something around every call. */
function wrapped(
  client: ApiClient,
  around: (call: () => Promise<unknown>) => Promise<unknown>,
): ApiClient {
  return Object.fromEntries(
    Object.entries(client).map(([name, value]) => [
      name,
      typeof value === "function"
        ? (...args: unknown[]) =>
            around(() =>
              (value as (...all: unknown[]) => Promise<unknown>)(...args),
            )
        : value,
    ]),
  ) as unknown as ApiClient;
}

/** Many calls in a row: each one is repeated by itself. */
function retrying(client: ApiClient): ApiClient {
  return wrapped(client, (call) =>
    withRetry(call, ({ status }) => status === 429 || status >= 503),
  );
}
