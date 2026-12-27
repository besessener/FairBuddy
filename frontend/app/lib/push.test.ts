import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Session, SessionState } from "./auth/session";
import type { PushDevice } from "./client";
import { PUSH_MARK } from "./pushMemory";

/** 65 bytes, of which the text has every sign that addresses write differently. */
const BYTES = new Uint8Array(65).fill(255, 0, 40).fill(251, 40);
const KEY = Buffer.from(BYTES).toString("base64url");

let count: number;
let here: FakeSubscription | null;
/** Notifications on display. */
let shown: string[];
let isListed: boolean;
let answer: NotificationPermission;
let isSupported: boolean;
/** The next calls of the API get these. 0: no connection. */
let statuses: number[];
let calls: { method: string; token: string | null; body: unknown }[];
let items: Map<string, string>;
let language: string;
let signIn: number;
/** The sign-in of the token that replaces a refused one. */
let nextSignIn: number;
let state: SessionState;
/** What happens while the server is asked. */
let meanwhile: () => void | Promise<void>;

class FakeSubscription {
  readonly endpoint = `https://push.example.com/${(count += 1)}`;
  readonly options;
  constructor(key: string | null) {
    const bytes = key && new Uint8Array(Buffer.from(key, "base64url"));
    this.options = { applicationServerKey: bytes ? bytes.buffer : null };
  }
  toJSON = () => ({ keys: { p256dh: "BQ", auth: "AA" } });
  unsubscribe = async () => {
    if (here === this) here = null;
    return true;
  };
}

const tokenOf = (auth_time: number) =>
  `head.${Buffer.from(JSON.stringify({ auth_time })).toString("base64url")}.sign`;
const session = {
  getState: () => state,
  getAccessToken: async (force) => {
    if (force) signIn = nextSignIn;
    return tokenOf(signIn);
  },
} as Partial<Session> as Session;

const load = () => import("./push");
const mark = () => items.get(PUSH_MARK);
const saved = () =>
  calls
    .filter(({ method }) => method === "PUT")
    .map(({ body }) => (body as PushDevice).endpoint);

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_PUSH_KEY", KEY);
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/FairBuddy");
  count = 0;
  here = null;
  shown = [];
  isListed = true;
  answer = "granted";
  isSupported = true;
  statuses = [];
  calls = [];
  items = new Map();
  language = "en";
  signIn = 7;
  nextSignIn = 7;
  state = { status: "signed-in", user: "ada", ended: false, stays: true };
  meanwhile = () => undefined;

  const registration = {
    getNotifications: async () => {
      if (!isListed) throw new Error("no list");
      return shown.map((title) => ({
        close: () => (shown = shown.filter((other) => other !== title)),
      }));
    },
    pushManager: {
      getSubscription: async () => here,
      subscribe: async (options: PushSubscriptionOptionsInit) => {
        expect(options.userVisibleOnly).toBe(true);
        if (!isSupported) throw new DOMException("no service", "AbortError");
        // The browser gives the one that is there again.
        here ??= new FakeSubscription(options.applicationServerKey as string);
        return here;
      },
    },
  };
  vi.stubGlobal("navigator", {
    get languages() {
      return [language];
    },
    serviceWorker: {
      getRegistration: async (scope: string) =>
        scope === "/FairBuddy/" ? registration : undefined,
      ready: Promise.resolve(registration),
    },
  });
  vi.stubGlobal("Notification", { requestPermission: async () => answer });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.example.com/me/push");
    calls.push({
      method: init.method!,
      token: new Headers(init.headers).get("authorization"),
      body: init.body ? JSON.parse(init.body as string) : null,
    });
    await meanwhile();
    const status = statuses.shift() ?? 204;
    if (status === 0) throw new TypeError("offline");
    return new Response(null, { status });
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("turning on", () => {
  it("tells the server what the browser has got", async () => {
    const { enablePush } = await load();
    language = "de";
    expect(await enablePush(session)).toBe("granted");
    expect(calls).toEqual([
      {
        method: "PUT",
        token: `Bearer ${await session.getAccessToken()}`,
        body: { endpoint: here!.endpoint, p256dh: "BQ", auth: "AA", language },
      },
    ]);
    expect(mark()).toBe(`${here!.endpoint} de 7`);
  });

  it("never takes over what somebody else has left", async () => {
    here = new FakeSubscription(KEY);
    const { enablePush } = await load();
    await enablePush(session);
    expect(saved()).toEqual(["https://push.example.com/2"]);
  });

  it.each(["denied", "default"] as const)(
    "does nothing when the answer is %s",
    async (reply) => {
      answer = reply;
      const { enablePush } = await load();
      expect(await enablePush(session)).toBe(reply);
      expect([here, calls.length, mark()]).toEqual([null, 0, undefined]);
    },
  );

  it("leaves nothing behind when the server does not have it", async () => {
    statuses = [500];
    const { enablePush } = await load();
    await expect(enablePush(session)).rejects.toThrow("internal");
    expect([here, mark()]).toEqual([null, undefined]);
  });

  it("fails without a worker or a push service", async () => {
    isSupported = false;
    const { enablePush } = await load();
    await expect(enablePush(session)).rejects.toThrow("no service");
    vi.stubGlobal("navigator", {
      serviceWorker: { getRegistration: async () => undefined },
    });
    await expect(enablePush(session)).rejects.toThrow("no worker");
    expect(calls).toEqual([]);
  });

  it("does not outlive a sign-out that comes in between", async () => {
    meanwhile = () => void (state = { ...state, stays: false });
    const { enablePush } = await load();
    await expect(enablePush(session)).rejects.toThrow("signed out");
    expect([here, mark()]).toEqual([null, undefined]);
  });
});

describe("turning off", () => {
  it("needs only the browser", async () => {
    const { disablePush, enablePush } = await load();
    await enablePush(session);
    await disablePush();
    expect([here, mark(), calls.length]).toEqual([null, undefined, 1]);
    await disablePush();
  });

  it("takes away what is on display", async () => {
    const { disablePush, enablePush } = await load();
    await enablePush(session);
    shown = ["Cabin", "Trip"];
    await disablePush();
    expect([shown, here, mark()]).toEqual([[], null, undefined]);
  });

  it("ends them also when the browser does not say what is on display", async () => {
    const { disablePush, enablePush } = await load();
    await enablePush(session);
    isListed = false;
    await disablePush();
    expect([here, mark()]).toEqual([null, undefined]);
  });

  it("does not wait for the server when somebody signs out", async () => {
    const { enablePush, endPush, syncPush } = await load();
    await enablePush(session);
    let reply = () => {};
    meanwhile = () => new Promise((resolve) => (reply = resolve));
    language = "de";
    const syncing = syncPush(session);
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    state = { ...state, status: "signed-out", stays: false };
    await endPush();
    expect([here, mark()]).toEqual([null, undefined]);
    reply();
    await syncing;
    expect([here, mark()]).toEqual([null, undefined]);
  });

  it("on all devices needs only a token", async () => {
    const { removePushes } = await load();
    await removePushes("token");
    expect(calls).toEqual([
      { method: "DELETE", token: "Bearer token", body: null },
    ]);
  });
});

describe("keeping both sides together", () => {
  /** Turned on, and then something changes. */
  async function on() {
    const push = await load();
    await push.enablePush(session);
    calls = [];
    return push;
  }
  const again = (number: number, words = "en 7") => {
    const endpoint = `https://push.example.com/${number}`;
    expect(saved()).toEqual([endpoint]);
    expect(here!.endpoint).toBe(endpoint);
    expect(mark()).toBe(`${endpoint} ${words}`);
  };

  it("has nothing to do when nothing has changed", async () => {
    const { syncPush } = await on();
    await syncPush(session);
    expect(calls).toEqual([]);
    expect(here!.endpoint).toBe("https://push.example.com/1");
  });

  it("tells the server about another language", async () => {
    const { syncPush } = await on();
    language = "de";
    await syncPush(session);
    again(1, "de 7");
  });

  it("tells the server when the browser has another address", async () => {
    const { syncPush } = await on();
    here = new FakeSubscription(KEY);
    await syncPush(session);
    again(2);
  });

  it("begins anew after another sign-in", async () => {
    const { syncPush } = await on();
    signIn = 8;
    await syncPush(session);
    again(2, "en 8");
  });

  it("leaves it alone when another tab has signed in later", async () => {
    const { syncPush } = await on();
    signIn = 6;
    await syncPush(session);
    expect([here!.endpoint, calls.length]).toEqual([
      "https://push.example.com/1",
      0,
    ]);
    // Its own sign-in is over, so the server takes the device only with the later one.
    language = "de";
    statuses = [401];
    nextSignIn = 7;
    await syncPush(session);
    expect(calls.map(({ token }) => token)).toEqual([
      `Bearer ${tokenOf(6)}`,
      `Bearer ${tokenOf(7)}`,
    ]);
    expect(mark()).toBe(`${here!.endpoint} de 7`);
  });

  it.each([Buffer.from("old").toString("base64url"), null])(
    "begins anew when the server signs with another key than %s",
    async (key) => {
      const { syncPush } = await on();
      here = new FakeSubscription(key);
      items.set(PUSH_MARK, `${here.endpoint} en 7`);
      await syncPush(session);
      again(3);
    },
  );

  it("ends what no sign-in belongs to, also when nobody is signed in", async () => {
    const { syncPush } = await load();
    here = new FakeSubscription(KEY);
    await syncPush(null);
    expect(here).toBeNull();
  });

  it("is off when the browser has ended it", async () => {
    const { syncPush } = await on();
    here = null;
    await syncPush(session);
    expect([mark(), calls.length]).toEqual([undefined, 0]);
  });

  it("is off when this site has none any more", async () => {
    await on();
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_PUSH_KEY", "");
    const { syncPush } = await load();
    await syncPush(session);
    expect([here, mark()]).toEqual([null, undefined]);
  });

  it("waits while the session has only ended", async () => {
    const { syncPush } = await on();
    state = { ...state, status: "signed-out", stays: false };
    signIn = 8;
    await syncPush(session);
    await syncPush(null);
    expect(here!.endpoint).toBe("https://push.example.com/1");
    expect([mark(), calls.length]).toEqual([`${here!.endpoint} en 7`, 0]);
  });

  it.each([0, 503])("tries again after %s", async (status) => {
    const { syncPush } = await on();
    signIn = 8;
    statuses = [status];
    await syncPush(session);
    expect(mark()).toMatch(/ en 7$/);
    calls = [];
    await syncPush(session);
    again(3, "en 8");
  });

  it.each([400, 401])("is off when the server says %s", async (status) => {
    const { syncPush } = await on();
    signIn = 8;
    statuses = [status, status];
    await syncPush(session);
    expect([here, mark()]).toEqual([null, undefined]);
  });

  it("is off when the browser cannot begin anew", async () => {
    const { syncPush } = await on();
    signIn = 8;
    isSupported = false;
    await syncPush(session);
    expect([here, mark(), calls.length]).toEqual([null, undefined, 0]);
  });
});
