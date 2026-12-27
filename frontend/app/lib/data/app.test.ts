import "fake-indexeddb/auto";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session, SessionState } from "../auth/session";
import { lostItems } from "../../features/entry/lost";
import { changePhoto } from "../../features/settings/photo";
import type { ApiClient, Entry, Group, GroupView, Home } from "../client";
import { setClock, todayUtc } from "../clock";
import { DEMO_FLAT, DEMO_GROUP } from "../demo";
import { faceUrl, wantFace } from "../faces";
import { PUSH_MARK } from "../pushMemory";
import { ulid } from "../ulid";
import { App, DEMO_KEY, MODE_KEY } from "./app";
import { deleteDatabase, openDatabase } from "./database";
import {
  ADA,
  BEN,
  entry,
  FakeServer,
  FakeStorage,
  G,
  groupInput,
  input,
  JPEG,
  payment,
  PROFILE,
  settle,
} from "./fixtures.mjs";
import type { HttpPorts } from "./http";
import { ApiError } from "./retry";
import type { Channel } from "./tabs";

const OTHER_GROUP = "01JGGR0VP00000000000000002";

/** Signs in without passwords. Tokens are the names of the users. */
class FakeSession {
  state: SessionState = {
    status: "signed-out",
    user: null,
    ended: false,
    stays: false,
  };
  /** Who the server says I am, when `state` does not know it yet. */
  real: string | null = null;
  isOffline = false;
  forced = 0;
  private readonly listeners = new Set<() => void>();
  private readonly signOutListeners = new Set<() => void>();

  constructor(private readonly local: FakeStorage) {
    const stored = local.items.get("fairbuddy.session");
    if (!stored) return;
    this.real = stored;
    this.state = {
      status: "signed-in",
      user: null,
      ended: false,
      stays: true,
    };
  }

  set(change: Partial<SessionState>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }
  signInAs(user: string, stays = false) {
    this.real = user;
    if (stays) this.local.items.set("fairbuddy.session", user);
    this.set({ status: "signed-in", user, ended: false, stays });
  }
  end() {
    this.local.items.delete("fairbuddy.session");
    this.real = null;
    this.set({ status: "signed-out", user: null, ended: true, stays: false });
  }

  asSession(): Session {
    return {
      subscribe: (listener) => {
        this.listeners.add(listener);
        return () => void this.listeners.delete(listener);
      },
      getState: () => this.state,
      getAccessToken: async (force = false) => {
        if (force) this.forced += 1;
        if (this.isOffline) {
          throw Object.assign(new Error(), {
            name: "AuthError",
            code: "offline",
          });
        }
        if (!this.real) {
          throw Object.assign(new Error(), {
            name: "AuthError",
            code: "sessionEnded",
          });
        }
        if (this.state.user !== this.real) this.set({ user: this.real });
        return force ? `${this.real} again` : this.real;
      },
      signOut: async () => {
        this.local.items.delete("fairbuddy.session");
        this.real = null;
        this.set({ status: "signed-out", user: null, stays: false });
        this.signOutListeners.forEach((listener) => listener());
      },
      onSignOut: (listener) => {
        this.signOutListeners.add(listener);
        return () => void this.signOutListeners.delete(listener);
      },
    } as Partial<Session> as Session;
  }
}

interface OpenTab {
  app: App;
  session: FakeSession;
  tab: FakeStorage;
  hear: Set<(type: string) => void>;
}

/** One browser with a server for each user. */
class Device {
  readonly local = new FakeStorage();
  readonly servers = new Map<string, FakeServer>();
  readonly tabs: OpenTab[] = [];
  now = Date.parse("2026-06-15T10:00:00Z");
  isOnline = true;
  persisted = 0;
  reloads = 0;
  downloads: string[] = [];
  /** What was still stored each time the notifications were ended. */
  pushesEnded: string[][] = [];
  endPush = async (): Promise<void> => {
    throw new Error("offline");
  };
  /** So many downloads fail. */
  lost = 0;
  /** Every answer signs the photos of the groups anew. */
  private signed = 0;
  private sign<R>(answer: R): R {
    const one = (group: Group) =>
      group.imageUrl
        ? { ...group, imageUrl: `signed ${(this.signed += 1)}` }
        : group;
    const { group, groups } = (answer ?? {}) as Partial<Home & GroupView>;
    if (group) return { ...answer, group: one(group) };
    return groups ? { ...answer, groups: groups.map(one) } : answer;
  }
  /** Tokens the servers do not accept any more. */
  refused = new Set<string>();
  private lock: Promise<unknown> = Promise.resolve();

  server(user: string): FakeServer {
    const known = this.servers.get(user);
    if (known) return known;
    const server = new FakeServer();
    this.servers.set(user, server);
    return server;
  }

  /** Asks for a token before every call, like the real one. */
  private cloud({ getToken, onReach }: Omit<HttpPorts, "baseUrl">): ApiClient {
    return new Proxy(this.server("").api, {
      get: (_target, name: keyof ApiClient) => {
        if (name === "kind") return "cloud";
        // A promise that gives this client asks whether it is a promise too.
        if (!(name in this.server("").api)) return undefined;
        return async (...args: never[]) => {
          let token = await getToken();
          if (this.refused.has(token)) token = await getToken(token);
          if (this.refused.has(token)) {
            throw new ApiError(401, "unauthorized");
          }
          const client = this.server(token.replace(" again", "")).client();
          const method = client[name] as (...all: never[]) => Promise<unknown>;
          try {
            const result = await method(...args);
            onReach(true);
            return this.sign(result);
          } catch (error) {
            onReach(error instanceof ApiError && error.status !== 0);
            throw error;
          }
        };
      },
    });
  }

  async open({
    search = "",
    tab = new FakeStorage(),
    hasAccounts = true,
  } = {}): Promise<OpenTab> {
    const session = new FakeSession(this.local);
    const hear: OpenTab["hear"] = new Set();
    const channel: Channel = {
      post: ({ type }) =>
        this.tabs
          .filter((other) => other.hear !== hear)
          .forEach((other) => other.hear.forEach((listener) => listener(type))),
      listen: (listener) => {
        hear.add(listener);
        return () => void hear.delete(listener);
      },
      close: () => undefined,
    };
    const app = new App({
      session: hasAccounts ? session.asSession() : null,
      createCloud: async (ports) => this.cloud(ports),
      local: this.local,
      tab,
      search,
      isOnline: () => this.isOnline,
      now: () => this.now,
      exclusive: (run) => {
        const next = this.lock.then(run);
        this.lock = next.catch(() => undefined);
        return next;
      },
      channel,
      persist: () => (this.persisted += 1),
      reload: () => (this.reloads += 1),
      download: async (url) => {
        this.downloads.push(url);
        if (this.lost-- > 0) throw new Error("picture: 503");
        return JPEG;
      },
      endPush: () => {
        this.pushesEnded.push(this.local.keys());
        return this.endPush();
      },
    });
    const opened = { app, session, tab, hear };
    this.tabs.push(opened);
    await app.start();
    await settle();
    return opened;
  }

  /** The tab is gone, whatever it was doing. */
  close(opened: OpenTab): void {
    this.tabs.splice(this.tabs.indexOf(opened), 1);
    opened.hear.clear();
    const { engine } = opened.app as unknown as {
      engine: { stop(): Promise<{ close(): void }> } | null;
    };
    void engine?.stop().then((data) => data.close());
  }
}

let device: Device;

beforeEach(() => {
  device = new Device();
  setClock(() => device.now);
});
afterEach(async () => {
  device.tabs.forEach(({ app }) => {
    const { engine } = app as unknown as {
      engine: { stop(): Promise<{ close(): void }> } | null;
    };
    void engine?.stop().then((data) => data.close());
  });
  await settle();
  await deleteDatabase("fairbuddy.cloud");
  await deleteDatabase("fairbuddy.trial");
  setClock(null);
  vi.restoreAllMocks();
});

const titles = (app: App, group = G) =>
  app
    .getGroup(group)
    .entries.map(({ title }) => title)
    .sort();
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: ApiError) => error,
  );
/** What is on the disk, as text. */
async function onDisk(name: string): Promise<string> {
  const database = await openDatabase(name);
  const all = await database.transact(
    ["kv", "groups", "entries", "queue", "images", "drafts"],
    async (transaction) => {
      const parts: unknown[] = [];
      for (const store of ["kv", "groups", "entries", "queue"] as const) {
        parts.push(await transaction.rows(store));
      }
      return JSON.stringify(parts);
    },
  );
  database.close();
  return all;
}

/** What a tab with the next version of the app does. */
async function openNewer(name: string): Promise<void> {
  (await openDatabase(name, undefined, 2)).close();
}

async function openTrial(): Promise<OpenTab> {
  device.local.items.set(MODE_KEY, "trial");
  const opened = await device.open();
  opened.app.putProfile(PROFILE);
  opened.app.createGroup(groupInput());
  opened.app.openGroup(G);
  await settle();
  return opened;
}

async function openCloud({ stays = false, user = "ada" } = {}) {
  const server = device.server(user);
  if (!(await server.api.getHome()).profile) await server.fill();
  const opened = await device.open();
  opened.session.signInAs(user, stays);
  await settle();
  opened.app.openGroup(G);
  await settle();
  return { ...opened, server };
}

describe("modes", () => {
  it("knows nobody at first", async () => {
    const { app } = await device.open();
    expect(app.getMode()).toBe("none");
    expect(app.getSync()).toMatchObject({ mode: "cloud", queue: [] });
    expect(app.getHome()).toEqual({ status: "loading" });
    expect(app.getClient()).toBeNull();
    expect(() => app.createGroup(groupInput())).toThrow(ApiError);
  });

  it("tells the mode before anything is loaded", () => {
    device.local.items.set(MODE_KEY, "trial");
    const opening = device.open();
    expect(device.tabs[0]?.app.getSync().mode).toBe("trial");
    return opening;
  });

  it("names the currency that a new expense was made for", async () => {
    const { app } = await openTrial();
    app.updateGroup(G, { currency: "USD" });
    app.createEntry(G, entry({ currency: "USD" }));
    expect(app.getSync().queue.at(-1)?.mutation).toMatchObject({
      entry: { baseCurrency: "USD" },
    });
    await settle();
    expect(app.getSync().queue).toEqual([]);
  });

  it("gives the same status until something of it changes", async () => {
    const { app } = await openTrial();
    const before = app.getSync();
    let told = 0;
    const stop = app.subscribe(() => {
      told += 1;
      app.getSync();
    });
    await app.refresh();
    await settle();
    stop();
    expect(told).toBeGreaterThan(0);
    expect(app.getSync()).toBe(before);
    app.createEntry(G, entry({ title: "Pizza" }));
    expect(app.getSync()).not.toBe(before);
    expect(app.getSync().queue).toHaveLength(1);
  });

  it("keeps a trial on this device", async () => {
    const first = await openTrial();
    expect(first.app.getSync()).toMatchObject({
      mode: "trial",
      online: true,
      storage: "ok",
      queue: [],
    });
    first.app.createEntry(G, entry({ title: "Pizza" }));
    expect(titles(first.app)).toEqual(["Pizza"]);
    await settle();
    expect(device.persisted).toBeGreaterThan(0);
    device.close(first);

    const second = await device.open();
    expect(second.app.getHome().status).toBe("ready");
    second.app.openGroup(G);
    await settle();
    expect(titles(second.app)).toEqual(["Pizza"]);
    expect(second.app.getGroup(G)).toMatchObject({
      status: "ready",
      complete: true,
    });
  });

  it("starts a trial and ends it without a trace", async () => {
    const { app } = await device.open();
    app.startTrial();
    await settle();
    expect(device.local.items.get(MODE_KEY)).toBe("trial");
    app.putProfile(PROFILE);
    app.createGroup(groupInput());
    await settle();
    await app.endTrial();
    expect(app.getMode()).toBe("none");
    expect(app.getState().groups).toEqual({});
    expect(device.local.items.has(MODE_KEY)).toBe(false);
    expect(await onDisk("fairbuddy.trial")).toBe("[[],[],[],[]]");
  });

  it("shows the example with its own day, for this tab only", async () => {
    const { app, tab } = await device.open({ search: "?demo=1" });
    expect(app.getSync().mode).toBe("demo");
    expect(Object.keys(app.getState().groups).sort()).toEqual(
      [DEMO_FLAT, DEMO_GROUP].sort(),
    );
    expect(todayUtc()).toBe("2026-06-15");
    expect(tab.items.get(DEMO_KEY)).toBe("1");
    device.now = Date.parse("2030-01-01T00:00:00Z");
    expect(todayUtc()).toBe("2026-06-15");
    expect(app.hasUnsaved()).toBe(false);

    const again = await device.open({ tab });
    expect(again.app.getMode()).toBe("demo");
    expect((await device.open()).app.getMode()).toBe("none");
  });

  it("leaves the example for an own trial", async () => {
    const { app, tab } = await device.open({ search: "?demo=1" });
    app.startTrial();
    await settle();
    expect(app.getSync().mode).toBe("trial");
    expect(app.getState().groups).toEqual({});
    expect(tab.items.has(DEMO_KEY)).toBe(false);
  });

  it("shows changes of the trial in another tab", async () => {
    const first = await openTrial();
    const second = await device.open();
    second.app.openGroup(G);
    await settle();
    first.app.createEntry(G, entry({ title: "Pizza" }));
    await settle(60);
    expect(titles(second.app)).toEqual(["Pizza"]);
    await first.app.endTrial();
    await settle();
    expect(second.app.getMode()).toBe("none");
    expect(second.app.getState().groups).toEqual({});
  });

  it("goes on in memory when the browser does not store anything", async () => {
    vi.spyOn(indexedDB, "open").mockImplementation(() => {
      throw new DOMException("no", "SecurityError");
    });
    device.local.isBlocked = true;
    const { app } = await device.open();
    app.startTrial();
    await settle();
    app.putProfile(PROFILE);
    app.createGroup(groupInput());
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(app.getSync()).toMatchObject({ mode: "trial", storage: "memory" });
    expect(titles(app)).toEqual(["Pizza"]);
  });
});

describe("an account", () => {
  it("stores nothing unless the person stays signed in", async () => {
    const { app, session } = await openCloud();
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(session.state.stays).toBe(false);
    expect(titles(app)).toEqual(["Pizza"]);
    expect(await onDisk("fairbuddy.cloud")).toBe("[[],[],[],[]]");
  });

  it("warns before unsent changes in memory get lost", async () => {
    const { app, server } = await openCloud();
    expect(app.hasUnsaved()).toBe(false);
    server.isDown = true;
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(app.hasUnsaved()).toBe(true);
    expect(app.getSync()).toMatchObject({ online: false });
  });

  it("notices by itself that the server is back", async () => {
    const { app, server } = await openCloud();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      server.isDown = true;
      app.createEntry(G, entry({ title: "Pizza" }));
      await settle();
      // Still down at the first look, so there has to be another one.
      await vi.advanceTimersByTimeAsync(10_000);
      await settle();
      expect(app.getSync().online).toBe(false);
      server.isDown = false;
      await vi.advanceTimersByTimeAsync(10_000);
      await settle();
      expect(app.getSync()).toMatchObject({ online: true, queue: [] });
      expect(await server.titles()).toEqual(["Pizza"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps unsent expenses over a reload and sends them once", async () => {
    const first = await openCloud({ stays: true });
    first.server.isDown = true;
    first.app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(first.app.hasUnsaved()).toBe(false);
    device.close(first);

    const second = await device.open();
    expect(second.app.getSync()).toMatchObject({
      mode: "cloud",
      storage: "ok",
    });
    second.app.openGroup(G);
    await settle();
    expect(titles(second.app)).toEqual(["Pizza"]);
    expect(second.app.getSync().queue).toHaveLength(1);
    first.server.isDown = false;
    await second.app.refresh();
    await settle();
    expect(second.app.getSync()).toMatchObject({ online: true, queue: [] });
    expect(await first.server.titles()).toEqual(["Pizza"]);
  });

  it("reads the group on the screen before home when it starts", async () => {
    const first = await openCloud({ stays: true });
    device.close(first);
    first.server.calls.length = 0;
    const starting = device.open();
    const { app } = device.tabs.at(-1)!;
    // The page opens the group as soon as it can draw it.
    while (app.getHome().status === "loading") await settle(1);
    app.openGroup(G);
    await starting;
    expect(first.server.calls).toEqual(["getGroup", "getHome"]);
  });

  it("shows what is stored when it starts without a connection", async () => {
    const first = await openCloud({ stays: true });
    first.app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    device.close(first);
    device.isOnline = false;
    const second = device.open();
    device.tabs.at(-1)!.session.isOffline = true;
    const { app, session } = await second;
    app.openGroup(G);
    await settle();
    expect(session.state.user).toBeNull();
    expect(app.getHome().status).toBe("ready");
    expect(titles(app)).toEqual(["Pizza"]);
    expect(app.getSync()).toMatchObject({ online: false });
    app.createEntry(G, entry({ title: "Taxi" }));
    await settle();
    session.isOffline = false;
    device.isOnline = true;
    await app.refresh();
    await settle();
    expect(await first.server.titles()).toEqual(["Pizza", "Taxi"]);
  });

  it("never sends or shows what belongs to somebody else", async () => {
    const first = await openCloud({ stays: true });
    first.server.isDown = true;
    first.app.createEntry(G, entry({ title: "Secret" }));
    await settle();
    device.close(first);
    device.local.items.delete("fairbuddy.session");

    await device.server("ben").fill();
    const { app } = await openCloud({ stays: true, user: "ben" });
    await settle();
    expect(titles(app)).toEqual([]);
    expect(app.getSync().queue).toEqual([]);
    expect(await device.server("ben").titles()).toEqual([]);
    expect(await onDisk("fairbuddy.cloud")).not.toContain("Secret");
  });

  it("notices only while sending that somebody else is signed in", async () => {
    const first = await openCloud({ stays: true });
    first.server.isDown = true;
    first.app.createEntry(G, entry({ title: "Secret" }));
    await settle();
    device.close(first);
    await device.server("ben").fill();
    device.local.items.set("fairbuddy.session", "ben");

    const { app } = await device.open();
    await settle(60);
    app.openGroup(G);
    await settle();
    expect(app.getMode()).toBe("cloud");
    expect(titles(app)).toEqual([]);
    expect(await device.server("ben").titles()).toEqual([]);
    expect(app.getHome().status).toBe("ready");
  });

  it("waits with unsent changes until the same person is back", async () => {
    const { app, session, server } = await openCloud();
    server.isDown = true;
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    session.end();
    server.isDown = false;
    await app.refresh();
    await settle();
    expect(await server.titles()).toEqual([]);
    expect(app.getSync().queue).toHaveLength(1);

    session.signInAs("ada");
    await settle();
    expect(await server.titles()).toEqual(["Pizza"]);
    expect(titles(app)).toEqual(["Pizza"]);
  });

  it("moves unsent changes to the disk when the person now stays", async () => {
    const { app, session, server } = await openCloud();
    server.isDown = true;
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    session.end();
    session.signInAs("ada", true);
    await settle();
    expect(await onDisk("fairbuddy.cloud")).toContain("Pizza");
    server.isDown = false;
    await app.refresh();
    await settle();
    expect(await server.titles()).toEqual(["Pizza"]);
  });

  it("takes unsent changes off the disk when the person does not stay", async () => {
    const { app, session, server } = await openCloud({ stays: true });
    server.isDown = true;
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    session.end();
    session.signInAs("ada");
    await settle(100);
    expect(await onDisk("fairbuddy.cloud")).toBe("[[],[],[],[]]");
    server.isDown = false;
    await app.refresh();
    await settle();
    expect(await server.titles()).toEqual(["Pizza"]);
  });

  it("drops them when somebody else comes instead", async () => {
    const { app, session, server } = await openCloud();
    server.isDown = true;
    app.createEntry(G, entry({ title: "Secret" }));
    await settle();
    await device.server("ben").fill();
    session.end();
    session.signInAs("ben");
    await settle();
    expect(app.getSync().queue).toEqual([]);
    expect(await device.server("ben").titles()).toEqual([]);
  });

  it("leaves the data of another tab alone that stays signed in", async () => {
    const first = await device.open();
    const second = await openCloud({ stays: true });
    second.server.isDown = true;
    second.app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    await device.server("ben").fill();
    first.session.signInAs("ben");
    await settle();
    expect(second.app.getSync().queue).toHaveLength(1);
    expect(await onDisk("fairbuddy.cloud")).toContain("Pizza");
  });

  it("asks for another token when the first is not accepted", async () => {
    const { app, session, server } = await openCloud();
    device.refused.add("ada");
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(session.forced).toBeGreaterThan(0);
    expect(await server.titles()).toEqual(["Pizza"]);
  });

  it("deletes everything on this device after signing out", async () => {
    const { app } = await openCloud({ stays: true });
    const other = await device.open();
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    await app.signedOut();
    await settle();
    expect(app.getMode()).toBe("none");
    expect(app.getState().groups).toEqual({});
    expect(await onDisk("fairbuddy.cloud")).toBe("[[],[],[],[]]");
    expect(other.app.getState().groups).toEqual({});
  });

  it("does the same when the account was deleted elsewhere", async () => {
    const { app, session, server } = await openCloud({ stays: true });
    server.faults = [new ApiError(410, "account_deleted")];
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(session.state.status).toBe("signed-out");
    expect(app.getState().groups).toEqual({});
    expect(await onDisk("fairbuddy.cloud")).toBe("[[],[],[],[]]");
  });

  it("notices it when something is only read", async () => {
    const { app, session, server } = await openCloud({ stays: true });
    server.api.getMyPaymentDetails = async () => {
      throw new ApiError(410, "account_deleted");
    };
    const read = app.run((client) => client.getMyPaymentDetails());
    await expect(read).rejects.toMatchObject({ code: "account_deleted" });
    await settle();
    expect(session.state.status).toBe("signed-out");
  });

  it("signs out by itself after deleting the account", async () => {
    const { app, session } = await openCloud({ stays: true });
    await app.run((client) => client.deleteAccount());
    await settle();
    expect(session.state.status).toBe("signed-out");
    expect(app.getMode()).toBe("none");
    expect(await onDisk("fairbuddy.cloud")).toBe("[[],[],[],[]]");
  });
});

describe("actions", () => {
  it("undoes each of them", async () => {
    const { app, server } = await openCloud();
    const pizza = entry({ title: "Pizza" });
    app.createEntry(G, pizza);
    await settle();
    const steps: [() => ReturnType<App["createEntry"]>, () => unknown][] = [
      [
        () => app.updateGroup(G, { name: "Porto" }),
        () => app.getState().groups[G]?.name,
      ],
      [
        () => app.renameMember(G, BEN, "Benjamin"),
        () => app.getState().groups[G]?.members[1]?.name,
      ],
      [
        () => app.putProfile({ ...PROFILE, color: "mint" }),
        () => app.getState().profile?.color,
      ],
      [
        () => app.updateEntry(G, pizza.id, input({ title: "Pasta" })),
        () => titles(app),
      ],
      [() => app.deleteEntries(G, [pizza.id]), () => titles(app)],
      [() => app.createEntry(G, entry({ title: "Taxi" })), () => titles(app)],
    ];
    for (const [act, look] of steps) {
      const before = look();
      const { undo } = act();
      expect(look()).not.toEqual(before);
      await settle();
      undo?.();
      expect(look()).toEqual(before);
      await settle();
      expect(look()).toEqual(before);
    }
    expect(await server.titles()).toEqual(["Pizza"]);
  });

  it("undoes only once", async () => {
    const { app, server } = await openCloud();
    const { undo } = app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    undo?.();
    undo?.();
    await settle();
    expect(server.calls.filter((name) => name === "deleteEntry")).toHaveLength(
      1,
    );
    expect(app.getSync().queue).toEqual([]);
  });

  it("has no undo for what cannot be taken back", async () => {
    const { app } = await openCloud();
    const id = "01JGMEMBER0000000000000NEW";
    expect(app.addMember(G, { id, name: "Kim" }).undo).toBeNull();
    expect(app.linkGroup(G, { pinned: true }).undo).toBeNull();
    const group = groupInput({ id: OTHER_GROUP });
    expect(app.createGroup(group).undo).toBeNull();
    expect(app.deleteEntries(G, []).undo).toBeNull();
    const paid = entry(payment(BEN, ADA, 500));
    app.createEntry(G, paid);
    expect(app.confirmEntry(G, paid.id).undo).toBeNull();
    await settle();
    expect(app.getState().groups[G]).toMatchObject({ pinned: true });
    expect(app.getState().groups[G]?.members.at(-1)?.name).toBe("Kim");
  });

  it("brings back many deleted entries with one tap", async () => {
    const { app, server } = await openCloud();
    const all = ["A", "B", "C"].map((title) => entry({ title }));
    all.forEach((each) => app.createEntry(G, each));
    await settle();
    const ids = all.map(({ id }) => id);
    const { undo } = app.deleteEntries(G, ids);
    expect(titles(app)).toEqual([]);
    await settle();
    expect(await server.titles()).toEqual([]);
    undo?.();
    expect(titles(app)).toEqual(["A", "B", "C"]);
    await settle();
    expect(await server.titles()).toEqual(["A", "B", "C"]);
  });

  it("restores a deleted entry from the history", async () => {
    const { app, server } = await openCloud();
    const pizza = entry({ title: "Pizza" });
    app.createEntry(G, pizza);
    await settle();
    const held = app.getState().entries[G]?.[pizza.id] as Entry;
    app.deleteEntries(G, [pizza.id]);
    await settle();
    const { undo } = app.restoreEntry(G, held);
    await settle();
    expect(await server.titles()).toEqual(["Pizza"]);
    undo?.();
    await settle();
    expect(await server.titles()).toEqual([]);
  });

  it("still lists what was refused because the group is gone", async () => {
    const { app, server } = await openCloud();
    const lost = () => lostItems(app.getSync().queue, app.getState().groups);
    server.isDown = true;
    app.createEntry(G, entry({ title: "Firewood" }));
    await settle();
    await server.api.deleteGroup(G, 1);
    server.isDown = false;
    await app.refresh();
    await settle();
    expect(app.getState().groups).toEqual({});
    expect(lost()).toMatchObject([
      { kind: "entry.create", error: "not_found", state: "failed" },
    ]);
    // It is back: now the group itself lists it, and it can be sent.
    await app.run((client) => client.restoreGroup(G));
    await app.refresh();
    await settle();
    expect(app.getState().groups).toHaveProperty(G);
    expect(lost()).toEqual([]);
    app.retry(app.getSync().queue[0]!.id);
    await settle();
    expect(await server.titles()).toEqual(["Firewood"]);

    server.faults = [new ApiError(404, "not_found")];
    app.createEntry(G, entry({ title: "Lamp oil" }));
    await settle();
    const { version } = app.getState().groups[G]!;
    await app.run((client) => client.deleteGroup(G, version), G);
    expect(lost()).toHaveLength(1);
    app.discard(lost()[0]!.id);
    await settle();
    expect(app.getSync().queue).toEqual([]);
  });

  it("asks when somebody else was faster, and can insist", async () => {
    const { app, server } = await openCloud();
    const pizza = entry({ title: "Pizza" });
    app.createEntry(G, pizza);
    await settle();
    await server.api.updateEntry(G, pizza.id, {
      ...input({ title: "Theirs" }),
      version: 1,
    });
    await app.refresh();
    app.retryGroup(G);
    await settle();
    expect(titles(app)).toEqual(["Theirs"]);
    app.updateEntry(G, pizza.id, { ...input({ title: "Mine" }), version: 1 });
    await settle();
    const [item] = app.getSync().queue;
    expect(item).toMatchObject({
      state: "failed",
      error: "version_conflict",
      current: { title: "Theirs" },
    });
    expect(titles(app)).toEqual(["Theirs"]);
    app.keepMine(item!.id);
    await settle();
    expect(await server.titles()).toEqual(["Mine"]);
    expect(app.getSync().queue).toEqual([]);
  });

  it("can try a refused change again or drop it", async () => {
    const { app, server } = await openCloud();
    server.faults = [
      new ApiError(400, "invalid"),
      new ApiError(400, "invalid"),
    ];
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    const item = () => app.getSync().queue[0]!;
    expect(item()).toMatchObject({ state: "failed", error: "invalid" });
    app.retry(item().id);
    await settle();
    expect(item().state).toBe("failed");
    app.retry(item().id);
    await settle();
    expect(await server.titles()).toEqual(["Pizza"]);
    server.faults = [new ApiError(400, "invalid")];
    app.createEntry(G, entry({ title: "Taxi" }));
    await settle();
    app.discard(item().id);
    await settle();
    expect(app.getSync().queue).toEqual([]);
    expect(await server.titles()).toEqual(["Pizza"]);
  });
});

describe("photos", () => {
  const imageOf = (app: App, id: string) =>
    app.getState().entries[G]?.[id]?.imageId ?? null;

  it("sends an entry first and its photo after it", async () => {
    const { app, server } = await openCloud();
    const pizza = entry({ title: "Pizza" });
    app.createEntry(G, pizza, JPEG);
    const local = imageOf(app, pizza.id)!;
    const shown = await app.getClient()!.getImageUrl(G, local);
    expect(shown.url).toMatch(/^blob:/);
    await settle();
    const image = imageOf(app, pizza.id)!;
    expect(image).not.toBe(local);
    expect(await server.api.getImage(image)).not.toBeNull();
    const uploads = server.calls.filter((name) => name === "uploadImage");
    expect(uploads).toHaveLength(1);
    // Without a download, as it is still here.
    await app.getClient()!.getImageUrl(G, image);
    expect(server.calls).not.toContain("getImageUrl");
  });

  it("loads the one of somebody else once, and keeps it only in this tab", async () => {
    const { app, server } = await openCloud({ stays: true });
    const pizza = entry({ title: "Pizza" });
    await server.api.createEntry(G, pizza);
    const image = await server.api.uploadImage(G, JPEG);
    await server.api.setEntryImage(G, pizza.id, image);
    const client = app.getClient()!;
    device.lost = 1;
    await expect(client.getImageUrl(G, image)).rejects.toThrow("picture");
    const { url } = await client.getImageUrl(G, image);
    expect(url).toMatch(/^blob:/);
    expect((await client.getImageUrl(G, image)).url).toBe(url);
    expect(device.downloads).toHaveLength(2);

    // Nothing of it is on the disk.
    const second = await device.open();
    await second.app.getClient()!.getImageUrl(G, image);
    expect(device.downloads).toHaveLength(3);
  });

  it("removes both when adding is undone", async () => {
    const { app, server } = await openCloud();
    server.isDown = true;
    const pizza = entry({ title: "Pizza" });
    const { undo } = app.createEntry(G, pizza, JPEG);
    undo?.();
    expect(titles(app)).toEqual([]);
    server.isDown = false;
    await app.refresh();
    await settle();
    expect(await server.titles()).toEqual([]);
    expect(app.getSync().queue).toEqual([]);
  });

  it("brings a removed photo back", async () => {
    const { app, server } = await openCloud();
    const pizza = entry({ title: "Pizza" });
    app.createEntry(G, pizza);
    await settle();
    const image = await server.api.uploadImage(G, JPEG);
    await server.api.setEntryImage(G, pizza.id, image);
    app.retryGroup(G);
    await settle();
    expect(imageOf(app, pizza.id)).toBe(image);

    const { undo } = app.setEntryImage(G, pizza.id, null);
    expect(imageOf(app, pizza.id)).toBeNull();
    await settle();
    expect(device.downloads).toHaveLength(1);
    expect(await server.api.getImage(image)).toBeNull();
    undo?.();
    await settle();
    const again = imageOf(app, pizza.id)!;
    expect(await server.api.getImage(again)).not.toBeNull();
    expect(app.getSync().queue).toEqual([]);
  });

  it("shows a group photo that is still on its way, also after a reload", async () => {
    const first = await openCloud({ stays: true });
    first.server.isDown = true;
    first.app.setGroupImage(G, JPEG);
    expect(first.app.getState().groups[G]?.imageUrl).toMatch(/^blob:/);
    await settle();
    device.close(first);
    const second = await device.open();
    expect(second.app.getState().groups[G]?.imageUrl).toMatch(/^blob:/);
    first.server.isDown = false;
    await second.app.refresh();
    await settle();
    expect(second.app.getSync().queue).toEqual([]);
    expect((await first.server.api.getGroup(G))?.group.imageId).not.toBeNull();
  });
});

describe("photos of groups", () => {
  const photoOf = (app: App) => app.getState().groups[G]?.imageUrl;
  async function givePhoto(server = device.server("ada")) {
    if (!(await server.api.getHome()).profile) await server.fill();
    await server.api.setGroupImage(G, await server.api.uploadImage(G, JPEG));
  }

  it("are loaded once and are there without a connection later", async () => {
    await givePhoto();
    const first = await openCloud({ stays: true });
    expect(photoOf(first.app)).toMatch(/^blob:/);
    expect(device.downloads).toHaveLength(1);
    device.close(first);

    // Longer than pictures stay that nobody needs.
    device.now += 40 * 86_400_000;
    first.server.isDown = true;
    let seen: string | null | undefined;
    const opening = device.open();
    const { app } = device.tabs.at(-1)!;
    app.subscribe(() => {
      if (G in app.getState().groups) seen ??= photoOf(app) ?? "emoji";
    });
    await opening;
    expect(seen).toMatch(/^blob:/);
    first.server.isDown = false;
    await app.refresh();
    app.retryGroup(G);
    await settle();
    expect(app.getSync().online).toBe(true);
    expect(photoOf(app)).toBe(seen);
    expect(device.downloads).toHaveLength(1);

    // That start has removed from the disk what nobody needs.
    device.close(device.tabs[0]!);
    const later = await device.open();
    await settle();
    expect(photoOf(later.app)).toMatch(/^blob:/);
    expect(device.downloads).toHaveLength(1);
  });

  it("follow when somebody else chooses another one, or none", async () => {
    await givePhoto();
    const { app, server } = await openCloud();
    const before = photoOf(app);
    await givePhoto();
    app.retryGroup(G);
    await settle();
    expect(photoOf(app)).toMatch(/^blob:/);
    expect(photoOf(app)).not.toBe(before);
    expect(device.downloads).toHaveLength(2);
    await server.api.deleteGroupImage(G);
    app.retryGroup(G);
    await settle();
    expect(photoOf(app)).toBeNull();
  });

  it("are asked for twice at most until the server is asked again", async () => {
    await givePhoto();
    device.lost = 2;
    const server = device.server("ada");
    const opened = await device.open();
    opened.session.signInAs("ada");
    await settle();
    const { app } = opened;
    app.createEntry(G, entry({ title: "Pizza" }));
    expect(photoOf(app)).toBeNull();
    expect(device.downloads).toHaveLength(2);
    server.isDown = true;
    await app.refresh();
    await settle();
    expect(device.downloads).toHaveLength(2);
    server.isDown = false;
    await app.refresh();
    await settle();
    expect(photoOf(app)).toMatch(/^blob:/);
    expect(device.downloads).toHaveLength(3);
  });

  it("do not make a group look changed that is not", async () => {
    await givePhoto();
    const { app } = await openCloud();
    const before = app.getState().groups[G];
    app.createGroup(groupInput({ id: OTHER_GROUP, name: "Flat" }));
    expect(app.getState().groups).toHaveProperty(OTHER_GROUP);
    expect(app.getState().groups[G]).toBe(before);
  });

  it("are there in a trial without a download", async () => {
    const { app } = await openTrial();
    app.setGroupImage(G, JPEG);
    await settle();
    expect(app.getSync().queue).toEqual([]);
    expect(photoOf(app)).toMatch(/^blob:/);
    device.close(device.tabs[0]!);
    const again = await device.open();
    expect(photoOf(again.app)).toMatch(/^blob:/);
    expect(device.downloads).toEqual([]);
  });
});

describe("photos of people", () => {
  const stops: (() => void)[] = [];
  const want = (...ids: string[]) =>
    stops.push(...ids.map((id) => wantFace(id)));
  const count = (server: FakeServer, name: string) =>
    server.calls.filter((call) => call === name).length;
  /** Somebody who has one, as the server knows it. */
  async function withPhoto(user = "ada") {
    const server = device.server(user);
    await server.fill();
    const id = await server.api.uploadProfileImage(JPEG);
    await server.api.setProfileImage(id);
    return { server, id };
  }

  afterEach(() => stops.splice(0).forEach((stop) => stop()));

  it("are loaded once and are there without a connection later", async () => {
    const { server, id } = await withPhoto();
    const first = await openCloud({ stays: true });
    want(id, ulid());
    await settle();
    expect(faceUrl(id)).toMatch(/^blob:/);
    expect(count(server, "getFaces")).toBe(1);
    expect(device.downloads).toHaveLength(1);
    device.close(first);

    // Longer than pictures stay that nobody needs.
    device.now += 40 * 86_400_000;
    server.isDown = true;
    const { app } = await device.open();
    await settle();
    expect(faceUrl(id)).toMatch(/^blob:/);
    expect(device.downloads).toHaveLength(1);
    await app.refresh();
    expect(count(server, "getFaces")).toBe(1);
  });

  it("are there as soon as the data of this device is", async () => {
    const { id } = await withPhoto();
    const first = await openCloud({ stays: true });
    want(id);
    await settle();
    device.close(first);
    let seen: string | null | undefined;
    const opening = device.open();
    const { app } = device.tabs.at(-1)!;
    app.subscribe(() => {
      if (app.getState().profile) seen ??= faceUrl(id);
    });
    // Nobody has asked for it on a page yet.
    await opening;
    expect(seen).toMatch(/^blob:/);
  });

  it("are tried again at once when one gets lost", async () => {
    const { id } = await withPhoto();
    await openCloud();
    device.lost = 1;
    want(id);
    await settle();
    expect(faceUrl(id)).toMatch(/^blob:/);
    expect(device.downloads).toHaveLength(2);
  });

  it("come with the next look at the page when two tries have failed", async () => {
    const { id } = await withPhoto();
    const { app } = await openCloud();
    device.lost = 2;
    want(id);
    await settle();
    expect(faceUrl(id)).toBeNull();
    await app.refresh();
    await settle();
    expect(faceUrl(id)).toMatch(/^blob:/);
  });

  it("are asked for a hundred at a time", async () => {
    const { server } = await withPhoto();
    const getFaces = vi.spyOn(server.api, "getFaces");
    await openCloud();
    want(...Array.from({ length: 101 }, () => ulid()));
    await settle();
    expect(getFaces.mock.calls.map(([ids]) => ids.length)).toEqual([100, 1]);
  });

  it("come when the connection is back", async () => {
    const { server, id } = await withPhoto();
    const { app } = await openCloud();
    server.isDown = true;
    want(id);
    await settle();
    expect(faceUrl(id)).toBeNull();
    expect(app.getSync().online).toBe(false);
    server.isDown = false;
    await app.refresh();
    await settle();
    expect(faceUrl(id)).toMatch(/^blob:/);
  });

  it("are not loaded again after I have chosen mine", async () => {
    const { app, server } = await openCloud();
    const local = await app.keepImage(JPEG);
    const jpeg = await app.readImage(local);
    const profile = await app.run((client) => changePhoto(client, local, jpeg));
    const id = profile.imageId!;
    expect(id).not.toBe(local);
    expect(app.getState().profile?.imageId).toBe(id);
    expect(app.getState().groups[G]?.members[0]?.imageId).toBe(id);
    want(id);
    await settle();
    expect(faceUrl(id)).toMatch(/^blob:/);
    expect(count(server, "getFaces")).toBe(0);
    await app.run((client) => client.deleteProfileImage());
    expect(app.getState().profile?.imageId).toBeNull();
  });

  it("are gone after signing out", async () => {
    const { id } = await withPhoto();
    const { session } = await openCloud({ stays: true });
    want(id);
    await settle();
    expect(faceUrl(id)).not.toBeNull();
    await session.asSession().signOut();
    await settle();
    expect(faceUrl(id)).toBeNull();
  });

  it("are kept in a trial without an account", async () => {
    const { app } = await openTrial();
    const image = await app.run((client) => client.uploadProfileImage(JPEG));
    await app.run((client) => client.setProfileImage(image));
    want(image);
    await settle();
    expect(faceUrl(image)).toMatch(/^blob:/);
    expect(app.getState().groups[G]?.members[0]?.imageId).toBe(image);
  });
});

describe("a page that is gone right after saving", () => {
  /** Nothing of the page runs any more, so what it has not saved by now is lost. */
  async function vanish(opened: OpenTab): Promise<void> {
    const left = new Map(device.local.items);
    vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(() => {
      throw new DOMException("gone", "InvalidStateError");
    });
    device.close(opened);
    await settle();
    vi.restoreAllMocks();
    device.local.items = left;
  }
  const journal = () =>
    [...device.local.items.keys()].filter((key) => key.includes(":"));

  it("loses nothing of a trial", async () => {
    const first = await openTrial();
    first.app.createGroup(groupInput({ id: OTHER_GROUP, name: "Flat" }));
    first.app.createEntry(G, entry({ title: "Pizza" }));
    expect(titles(first.app)).toEqual(["Pizza"]);
    expect(first.app.hasUnsaved()).toBe(false);
    await vanish(first);

    const second = await device.open();
    second.app.openGroup(G);
    await settle();
    expect(titles(second.app)).toEqual(["Pizza"]);
    expect(second.app.getState().groups[OTHER_GROUP]?.name).toBe("Flat");
    expect(second.app.getSync().queue).toEqual([]);
    expect(journal()).toEqual([]);
    expect(await onDisk("fairbuddy.trial")).toContain("Pizza");
  });

  it("loses nothing of an account, and nobody else gets it", async () => {
    const first = await openCloud({ stays: true });
    first.app.createEntry(G, entry({ title: "Pizza" }));
    expect(first.app.hasUnsaved()).toBe(false);
    await vanish(first);
    expect(journal()).toEqual([
      expect.stringMatching(/^fairbuddy\.cloud:ada:\w{26}$/),
    ]);
    const left = new Map(device.local.items);

    const second = await device.open();
    second.app.openGroup(G);
    await settle();
    expect(titles(second.app)).toEqual(["Pizza"]);
    expect(await first.server.titles()).toEqual(["Pizza"]);
    expect(journal()).toEqual([]);

    device.close(second);
    await settle();
    device.local.items = left;
    const { server } = await openCloud({ stays: true, user: "ben" });
    expect(await server.titles()).toEqual([]);
    expect(journal()).toEqual([]);
  });

  it("is made up for by a page that is still open", async () => {
    const [first, second] = [await openTrial(), await device.open()];
    second.app.openGroup(G);
    first.app.createEntry(G, entry({ title: "Pizza" }));
    const left = new Map(device.local.items);
    await vanish(first);
    device.local.items = left;
    await second.app.refresh();
    await settle();
    expect(titles(second.app)).toEqual(["Pizza"]);
    expect(journal()).toEqual([]);
  });

  it("leaves nothing behind when the trial ends or somebody signs out", async () => {
    const trial = await openTrial();
    device.local.items.set("fairbuddy.trial:1", "[]");
    await trial.app.endTrial();
    expect(journal()).toEqual([]);
    const { app } = await openCloud({ stays: true });
    device.local.items.set("fairbuddy.cloud:ada:1", "[]");
    await app.signedOut();
    expect(journal()).toEqual([]);
    expect(device.pushesEnded).toEqual([]);
  });

  it("ends the notifications of whoever signs out", async () => {
    const { app } = await openCloud({ stays: true });
    device.local.items.set(PUSH_MARK, "mark");
    await app.signedOut();
    // The mark goes also when the browser could not end them. The next start does it then.
    expect(device.pushesEnded).toHaveLength(1);
    expect(device.local.keys()).not.toContain(PUSH_MARK);
  });

  it("forgets the mark of the notifications first, and the data without waiting for them", async () => {
    const { app, session } = await openCloud({ stays: true });
    device.local.items.set(PUSH_MARK, "mark");
    expect(await onDisk("fairbuddy.cloud")).toContain("Lisbon");
    device.endPush = () => new Promise(() => undefined);
    let isLeft = false;
    void app.signedOut().then(() => (isLeft = true));
    // The page can be gone at any moment. What is left without a mark, the next start ends.
    expect(device.local.keys()).not.toContain(PUSH_MARK);
    expect(session.state.status).toBe("signed-out");
    expect(device.pushesEnded[0]).not.toContain(PUSH_MARK);
    await settle();
    expect(await onDisk("fairbuddy.cloud")).toBe("[[],[],[],[]]");
    // The next page would cut it off.
    expect(isLeft).toBe(false);
  });

  it("waits for the end of the notifications also when the session has told of the sign-out before", async () => {
    const { app, session } = await openCloud({ stays: true });
    device.local.items.set(PUSH_MARK, "mark");
    let end = () => {};
    device.endPush = () => new Promise((resolve) => (end = resolve));
    await session.asSession().signOut();
    let isLeft = false;
    const leaving = app.signedOut().then(() => (isLeft = true));
    await settle();
    expect(isLeft).toBe(false);
    end();
    await leaving;
    expect(device.pushesEnded).toHaveLength(1);
  });

  it("leaves the notifications on when a trial ends", async () => {
    const { app } = await openTrial();
    device.local.items.set(PUSH_MARK, "mark");
    await app.endTrial();
    expect(device.pushesEnded).toEqual([]);
    expect(device.local.keys()).toContain(PUSH_MARK);
  });

  it("writes nothing down for somebody who does not stay signed in", async () => {
    const { app } = await openCloud();
    app.createEntry(G, entry({ title: "Pizza" }));
    expect(journal()).toEqual([]);
    expect(app.hasUnsaved()).toBe(true);
  });

  it("keeps a picture that was chosen before", async () => {
    const first = await openTrial();
    const id = await first.app.keepImage(JPEG);
    const photo = (await first.app.readImage(id)) as Blob;
    const pizza = entry({ title: "Pizza" });
    first.app.createEntry(G, pizza, photo);
    expect(first.app.hasUnsaved()).toBe(false);
    await vanish(first);
    const second = await device.open();
    second.app.openGroup(G);
    await settle();
    expect(second.app.getSync().queue).toEqual([]);
    expect(
      second.app.getState().entries[G]?.[pizza.id]?.imageId,
    ).not.toBeNull();
  });

  it("is warned about while a new picture is being saved", async () => {
    const { app } = await openTrial();
    app.setGroupImage(G, JPEG);
    expect(app.hasUnsaved()).toBe(true);
    await settle();
    expect(app.hasUnsaved()).toBe(false);
  });
});

describe("calls that wait for their answer", () => {
  it("sends own changes first and reads again afterwards", async () => {
    const { app, server } = await openCloud();
    server.calls.length = 0;
    app.createEntry(G, entry({ title: "Pizza" }));
    const member = { id: "01JGMEMBER0000000000000NEW", name: "Kim" };
    await app.run((client) => client.addMember(G, member), G);
    expect(app.getState().groups[G]?.members.at(-1)?.name).toBe("Kim");
    const writes = server.calls.filter((name) => !name.startsWith("get"));
    expect(writes).toEqual(["createEntry", "addMember"]);
  });

  it("does not run while changes it relies on cannot be sent", async () => {
    const { app, server } = await openCloud();
    server.isDown = true;
    app.createEntry(G, entry({ title: "Pizza" }));
    const call = vi.fn();
    const error = await failure(app.run(call, G));
    expect(error).toMatchObject({ status: 0, code: "network" });
    expect(call).not.toHaveBeenCalled();
  });

  it("repeats a busy server but not a lost connection", async () => {
    const { app } = await openCloud();
    const busy = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(503, "busy", { retryAfterMs: 1 }))
      .mockResolvedValue("fine");
    expect(await app.run(busy)).toBe("fine");
    const down = vi.fn().mockRejectedValue(new ApiError(0, "network"));
    expect(await failure(app.run(down))).toMatchObject({ status: 0 });
    expect(down).toHaveBeenCalledTimes(1);
  });

  it("takes it as done when the group is already gone", async () => {
    const { app, server } = await openCloud();
    const version = app.getState().groups[G]!.version;
    await server.api.deleteGroup(G, version);
    await server.api.deleteAccount();
    await server.api.putProfile(PROFILE);
    await app.run((client) => client.deleteGroup(G, version), G);
    await app.run((client) => client.removeMember(G, ADA), G);
    expect(app.getState().groups).toEqual({});
    expect(app.getGroup(G).status).toBe("missing");
  });

  it("loads what is never kept again when something was sent", async () => {
    const { app } = await openCloud();
    const reload = vi.fn();
    const stop = app.onResources(reload);
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(reload).toHaveBeenCalled();
    reload.mockClear();
    stop();
    app.createEntry(G, entry({ title: "Taxi" }));
    await settle();
    expect(reload).not.toHaveBeenCalled();
  });

  it("reads all of a group again when a notification tells of it", async () => {
    const { app, server } = await openCloud();
    const reload = vi.fn();
    app.onResources(reload);
    await server.api.createEntry(G, entry({ title: "Pizza" }));
    await app.refresh();
    expect(titles(app)).toEqual([]);
    app.readNews(G);
    await settle();
    expect(titles(app)).toEqual(["Pizza"]);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("notices a connection that is back, and loads again what had failed", async () => {
    const { app, server } = await openCloud();
    const reload = vi.fn();
    app.onResources(reload);
    server.isDown = true;
    await expect(app.getClient()!.listActivity({})).rejects.toThrow();
    expect(app.getSync()).toMatchObject({ online: false });
    server.isDown = false;
    device.isOnline = false;
    await app.refresh();
    expect(app.getSync()).toMatchObject({ online: false });
    expect(reload).not.toHaveBeenCalled();
    device.isOnline = true;
    await app.refresh();
    expect(app.getSync()).toMatchObject({ online: true });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("says that it is offline when not even the session can be renewed", async () => {
    const { app, session, server } = await openCloud({ stays: true });
    expect(app.getSync().online).toBe(true);
    // Such as the login page of a hotel: the device itself believes that it is online.
    session.isOffline = true;
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(app.getSync()).toMatchObject({
      online: false,
      queue: [{ state: "waiting" }],
    });
    session.isOffline = false;
    await app.refresh();
    await settle();
    expect(app.getSync()).toMatchObject({ online: true, queue: [] });
    expect(await server.titles()).toEqual(["Pizza"]);
  });

  it("exports all groups or only some", async () => {
    const { app } = await openCloud();
    app.createEntry(G, entry({ title: "Pizza" }));
    app.createGroup(groupInput({ id: OTHER_GROUP, name: "Flat" }));
    const all = await app.exportAll();
    expect(all).toMatchObject({ format: "fairbuddy", version: 1 });
    expect(all.groups.map(({ group }) => group.id).sort()).toEqual([
      G,
      OTHER_GROUP,
    ]);
    const some = await app.exportAll([G]);
    expect(some.groups).toHaveLength(1);
    expect(some.groups[0]?.entries.map(({ title }) => title)).toEqual([
      "Pizza",
    ]);
  });
});

describe("what is shown", () => {
  it("keeps the same objects until something changes", async () => {
    const { app } = await openCloud();
    app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    expect(app.getState()).toBe(app.getState());
    expect(app.getSync()).toBe(app.getSync());
    expect(app.getHome()).toBe(app.getHome());
    expect(app.getGroup(G)).toBe(app.getGroup(G));
    const { entries } = app.getGroup(G);
    app.linkGroup(G, { pinned: true });
    expect(app.getGroup(G).group?.pinned).toBe(true);
    expect(app.getGroup(G).entries).toBe(entries);
  });

  it("sorts entries by day, then by id, newest first", async () => {
    const { app } = await openCloud();
    const make = (title: string, date: string) => entry({ title, date });
    app.createEntry(G, make("old", "2026-06-01"));
    app.createEntry(G, make("first", "2026-06-10"));
    app.createEntry(G, make("second", "2026-06-10"));
    app.createEntry(G, make("older", "2026-05-01"));
    const shown = app.getGroup(G).entries.map(({ title }) => title);
    expect(shown).toEqual(["second", "first", "old", "older"]);
  });

  it("tells a missing group from one that could not be loaded", async () => {
    const { app, server } = await openCloud();
    app.openGroup(OTHER_GROUP);
    expect(app.getGroup(OTHER_GROUP).status).toBe("loading");
    await settle();
    expect(app.getGroup(OTHER_GROUP).status).toBe("missing");
    server.isDown = true;
    app.openGroup("01JGGR0VP00000000000000003");
    await vi.waitFor(() =>
      expect(app.getGroup("01JGGR0VP00000000000000003").status).toBe("failed"),
    );
  });

  it("opens a new group at once", async () => {
    const { app, server } = await openCloud();
    server.isDown = true;
    app.createGroup(groupInput({ id: OTHER_GROUP }));
    expect(app.getGroup(OTHER_GROUP)).toMatchObject({
      status: "ready",
      complete: true,
      entries: [],
    });
  });

  it("says that home failed, and tries again when asked", async () => {
    const server = device.server("ada");
    await server.fill();
    server.isDown = true;
    const { app, session } = await device.open();
    session.signInAs("ada");
    await vi.waitFor(() => expect(app.getHome().status).toBe("failed"));
    server.isDown = false;
    await app.retryHome();
    expect(app.getHome().status).toBe("ready");
  });

  it("remembers small things and drafts of this mode", async () => {
    const { app } = await openCloud({ stays: true });
    await app.writeLocal("drafts", G, { title: "Pi" });
    expect(await app.readLocal("drafts", G)).toEqual({ title: "Pi" });
    await app.writeLocal("drafts", G, null);
    expect(await app.readLocal("drafts", G)).toBeNull();
    const photo = await app.keepImage(JPEG);
    expect((await app.readImage(photo))?.size).toBe(JPEG.size);
    expect(await app.readImage("01JGN0THING000000000000000")).toBeNull();
  });
});

describe("moving a trial to an account", () => {
  async function trialWithData() {
    const { app } = await openTrial();
    app.createEntry(G, entry({ title: "Pizza", amount: 1000 }), JPEG);
    app.createEntry(G, entry({ title: "Taxi", amount: 700 }));
    app.createEntry(G, entry({ ...payment(BEN, ADA, 300) }));
    app.setGroupImage(G, JPEG);
    app.updateGroup(G, {
      defaultSplit: { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } },
    });
    await settle();
    await app.run(
      (client) =>
        client.createRule(G, {
          id: "01JGRENT000000000000000000",
          every: "month",
          start: "2026-06-20",
          end: null,
          from: "2026-06-20",
          template: {
            title: "Rent",
            note: "",
            category: "home",
            amount: 900,
            payers: { [ADA]: 900 },
            split: { mode: "equal", members: [ADA, BEN] },
          },
        }),
      G,
    );
    return device.tabs[0]!;
  }

  async function expectMoved(server: FakeServer) {
    expect(await server.titles()).toEqual(["", "Pizza", "Taxi"]);
    const { groups, profile } = await server.api.getHome();
    expect(profile).toEqual(PROFILE);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({
      defaultSplit: { mode: "shares", values: { [ADA]: 2, [BEN]: 1 } },
      entryCount: 3,
      ruleCount: 1,
    });
    expect(groups[0]?.imageId).not.toBeNull();
    const { items } = await server.api.listEntries(G, {});
    const pizza = items.find(({ title }) => title === "Pizza");
    expect(pizza?.imageId).not.toBeNull();
    expect(await server.api.listRules(G)).toMatchObject([
      { next: "2026-06-20", status: "active", template: { title: "Rent" } },
    ]);
  }

  it("offers the groups, moves all of them and forgets the trial", async () => {
    const { app, session } = await trialWithData();
    const server = device.server("ada");
    session.signInAs("ada");
    await settle(60);
    expect(app.getMode()).toBe("cloud");
    expect(app.getTrialGroups().map(({ name }) => name)).toEqual(["Lisbon"]);
    const progress = vi.fn();
    await app.moveTrialGroups(progress);
    await settle();
    await expectMoved(server);
    expect(progress).toHaveBeenCalled();
    const [done, all] = progress.mock.calls.at(-1) as [number, number];
    expect(done).toBe(all);
    expect(app.getTrialGroups()).toEqual([]);
    expect(device.local.items.has(MODE_KEY)).toBe(false);
    expect(Object.keys(app.getState().groups)).toEqual([G]);
    expect(await onDisk("fairbuddy.trial")).toBe("[[],[],[],[]]");
  });

  it("loses and doubles nothing wherever the connection breaks", async () => {
    const { app, session } = await trialWithData();
    const server = device.server("ada");
    session.signInAs("ada");
    await settle(60);
    let isDone = false;
    for (let number = 0; !isDone && number < 60; number++) {
      // The first calls arrive, the next one is lost on the way back.
      const lost = Array.from({ length: number }, () => null);
      server.faults = [...lost, "lost"] as never;
      isDone = (await failure(app.moveTrialGroups(() => undefined))) === null;
      server.faults = [];
      if (isDone) break;
      expect(await onDisk("fairbuddy.trial")).toContain("Taxi");
      const titles = await server.titles().catch(() => []);
      expect(new Set(titles).size).toBe(titles.length);
    }
    expect(isDone).toBe(true);
    await expectMoved(server);
  });

  it("brings along what changed after an unfinished move", async () => {
    const { app, session } = await trialWithData();
    const server = device.server("ada");
    session.signInAs("ada");
    await settle(60);
    // Everything but the end arrives.
    const setImage = vi
      .spyOn(server.api, "setGroupImage")
      .mockRejectedValue(new ApiError(0, "network"));
    expect(await failure(app.moveTrialGroups(() => undefined))).toMatchObject({
      status: 0,
    });
    setImage.mockRestore();

    // Without the account the person goes on with the trial.
    session.end();
    await settle();
    expect(app.getMode()).toBe("trial");
    app.openGroup(G);
    await settle();
    const find = (title: string) =>
      app.getGroup(G).entries.find((held) => held.title === title)!;
    app.updateEntry(G, find("Pizza").id, input({ title: "Pasta" }));
    app.deleteEntries(G, [find("Taxi").id]);
    app.addMember(G, { id: "01JGMEMBER0000000000000NEW", name: "Kim" });
    app.createEntry(G, entry({ title: "Bus" }));
    await settle();
    session.signInAs("ada");
    await settle(60);
    await app.moveTrialGroups(() => undefined);
    expect(await server.titles()).toEqual(["", "Bus", "Pasta"]);
    const view = await server.api.getGroup(G);
    expect(view?.group.members.map(({ name }) => name)).toEqual([
      "Ada",
      "Ben",
      "Mia",
      "Kim",
    ]);
  });

  it("takes along what another tab adds in the meantime", async () => {
    const { app, session } = await trialWithData();
    const server = device.server("ada");
    session.signInAs("ada");
    await settle(60);
    const other = await openTrialTab();
    const link = server.api.setGroupImage.bind(server.api);
    vi.spyOn(server.api, "setGroupImage").mockImplementation(
      async (...args) => {
        other.app.createEntry(G, entry({ title: "Late" }));
        await settle();
        return link(...args);
      },
    );
    await app.moveTrialGroups(() => undefined);
    expect(await server.titles()).toEqual(["", "Late", "Pizza", "Taxi"]);
  });

  /** A tab in which nobody has signed in. */
  async function openTrialTab() {
    const opened = await device.open();
    opened.app.openGroup(G);
    await settle();
    expect(opened.app.getMode()).toBe("trial");
    return opened;
  }

  it("forgets a trial without groups when somebody signs in", async () => {
    const { app, session } = await device.open();
    app.startTrial();
    await settle();
    session.signInAs("ada");
    await settle(60);
    expect(device.local.items.has(MODE_KEY)).toBe(false);
    expect(app.getTrialGroups()).toEqual([]);
  });
});

describe("two tabs of one account", () => {
  it("follow when another person signs in in one of them", async () => {
    const first = await openCloud({ stays: true });
    first.app.createEntry(G, entry({ title: "Secret" }));
    await settle();
    await device.server("ben").fill();
    const second = await device.open();
    second.session.end();
    second.session.signInAs("ben", true);
    first.session.real = "ben"; // what a refresh finds in the storage
    await settle(150);
    for (const { app } of [first, second]) {
      expect(app.getMode()).toBe("cloud");
      app.openGroup(G);
      await settle();
      expect(titles(app)).toEqual([]);
    }
    expect(await onDisk("fairbuddy.cloud")).not.toContain("Secret");
  });

  it("show each other's changes without a shared disk too", async () => {
    const first = await openCloud();
    const second = await openCloud();
    first.app.createEntry(G, entry({ title: "Pizza" }));
    await settle(60);
    expect(titles(second.app)).toEqual(["Pizza"]);
  });

  it("reload when one has a newer version of the app, and lose nothing", async () => {
    const old = await openCloud({ stays: true });
    old.server.isDown = true;
    old.app.createEntry(G, entry({ title: "Pizza" }));
    await settle();
    await openNewer("fairbuddy.cloud");
    await settle();
    expect(device.reloads).toBe(1);
    expect(old.app.getMode()).toBe("cloud");
    // The reload can take a second.
    old.app.createEntry(G, entry({ title: "Taxi" }));
    await settle();
    expect(titles(old.app)).toEqual(["Pizza", "Taxi"]);
    const left = [...device.local.items.values()].join();
    expect(left).toContain("Pizza");
    expect(left).toContain("Taxi");
  });
});
