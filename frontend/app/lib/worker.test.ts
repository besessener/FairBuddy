import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

import { beforeEach, expect, it, vi } from "vitest";

const SCOPE = "https://example.com/FairBuddy/";
const SCRIPT = `${SCOPE}_next/static/chunks/a.js`;
const code = readFileSync(
  new URL("../../sw/worker.js", import.meta.url),
  "utf8",
);

/** By name, then by address. */
let stored: Map<string, Map<string, Response>>;
let load: ReturnType<typeof vi.fn<(request: Request) => Promise<Response>>>;
let listeners: Map<string, (event: object) => void>;
let navigator: { userAgent: string };
let show: ReturnType<typeof vi.fn>;

const addressOf = (request: Request | string) =>
  typeof request === "string" ? request : request.url;

function cacheOf(name: string) {
  const files = stored.get(name) ?? new Map<string, Response>();
  stored.set(name, files);
  const add = async (request: Request | string) => {
    const response = await load(new Request(request));
    if (!response.ok) throw new TypeError("not stored");
    files.set(addressOf(request), response);
  };
  return {
    match: async (request: Request | string) => files.get(addressOf(request)),
    put: async (request: Request, response: Response) =>
      void files.set(request.url, response),
    add,
    addAll: (requests: Request[]) => Promise.all(requests.map(add)),
  };
}

/** Calls the worker as the browser does and waits until it is done. */
async function send(type: string, event: object = {}): Promise<unknown> {
  let done: unknown;
  const wait = (promise: unknown) => void (done = promise);
  listeners.get(type)!({ ...event, waitUntil: wait, respondWith: wait });
  return done;
}

beforeEach(() => {
  stored = new Map();
  listeners = new Map();
  load = vi.fn(async () => new Response("new"));
  navigator = { userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" };
  show = vi.fn();
  const self = {
    registration: { scope: SCOPE, showNotification: show },
    clients: { claim: async () => undefined },
    addEventListener: (type: string, listener: (event: object) => void) =>
      listeners.set(type, listener),
  };
  const caches = {
    open: async (name: string) => cacheOf(name),
    keys: async () => [...stored.keys()],
    delete: async (name: string) => stored.delete(name),
  };
  const globals = {
    self,
    navigator,
    caches,
    fetch: load,
    Request,
    Response,
    URL,
  };
  runInContext(
    `const VERSION = "2", FILES = ["", "group/"];${code}`,
    createContext(globals),
  );
});

it("asks the server for every file of a new version, not the cache of the browser", async () => {
  await send("install");
  const asked = load.mock.calls.map(([{ url, cache }]) => [url, cache]);
  expect(asked).toEqual([
    [SCOPE, "no-cache"],
    [`${SCOPE}group/`, "no-cache"],
  ]);
  expect([...stored.get("fairbuddy-2")!.keys()]).toEqual([
    SCOPE,
    `${SCOPE}group/`,
  ]);
});

it("does not install a version with a missing file", async () => {
  load.mockResolvedValueOnce(new Response(null, { status: 404 }));
  await expect(send("install")).rejects.toThrow();
});

it("deletes its own older versions, and nothing of the other apps on this address", async () => {
  ["fairbuddy-1", "fairbuddy-2", "other-app"].forEach(cacheOf);
  await send("activate");
  expect([...stored.keys()]).toEqual(["fairbuddy-2", "other-app"]);
});

it("keeps a script it was asked for, but not the page that says it is missing", async () => {
  const ask = async () => {
    const answer = await send("fetch", { request: new Request(SCRIPT) });
    return (answer as Response).status;
  };
  load.mockResolvedValueOnce(new Response("gone", { status: 404 }));
  expect(await ask()).toBe(404);
  expect(await ask()).toBe(200);
  expect(await ask()).toBe(200);
  expect(load).toHaveBeenCalledTimes(2);
});

it("answers with the script itself from the cache, but with a new response for a page", async () => {
  const page = `${SCOPE}group/?g=1`;
  const cached = new Map(
    [SCRIPT, page].map((url) => [url, new Response("stored")]),
  );
  stored.set("fairbuddy-2", cached);
  const ask = (url: string, destination: string) =>
    send("fetch", { request: { url, method: "GET", destination } });
  // Chromium keeps the compiled code only with this very object.
  expect(await ask(SCRIPT, "script")).toBe(cached.get(SCRIPT));
  const answer = (await ask(page, "document")) as Response;
  expect(answer).not.toBe(cached.get(page));
  expect(await answer.text()).toBe("stored");
  expect(load).not.toHaveBeenCalled();
});

it("keeps the other files when one is missing", async () => {
  load.mockImplementation(async ({ url }) =>
    url === SCRIPT ? Response.error() : new Response("new"),
  );
  await send("message", { data: { keep: [SCRIPT, `${SCOPE}b.js`] } });
  expect([...stored.get("fairbuddy-2")!.keys()]).toEqual([`${SCOPE}b.js`]);
});

it.each([
  ["Android, which has the logo in front already", "Android 16", "clear.png"],
  ["a computer", "X11; Linux x86_64", "icon-192.png"],
])("shows the logo once on %s", async (_, system, icon) => {
  navigator.userAgent = `Mozilla/5.0 (${system}) Chrome/150.0.0.0`;
  const notification = {
    title: "Cabin",
    body: "Ben added Dinner, €48.00",
    navigate: `${SCOPE}group/?g=1`,
    icon: `${SCOPE}icon-192.png`,
    badge: `${SCOPE}badge.png`,
  };
  await send("push", { data: { json: () => ({ notification }) } });
  expect(show).toHaveBeenCalledExactlyOnceWith("Cabin", {
    body: notification.body,
    icon: SCOPE + icon,
    badge: notification.badge,
    data: notification.navigate,
  });
});
