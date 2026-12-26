import "fake-indexeddb/auto";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { setClock } from "../clock";
import { DEMO_GROUP } from "../demo";
import { deleteDatabase, memoryDatabase } from "./database";
import { entry, G, groupInput, PROFILE, settle } from "./fixtures.mjs";
import { createTrialApi } from "./trial";

/** Enough of a browser for the parts that connect the app with it. */
function stubBrowser(search = "") {
  const window = new EventTarget() as EventTarget & Record<string, unknown>;
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible",
  });
  // Like the real one: what it holds are its own properties, the methods are not.
  const storage = () => {
    const items: Record<string, string> = Object.create({
      getItem: (key: string) => (Object.hasOwn(items, key) ? items[key] : null),
      setItem: (key: string, value: string) => void (items[key] = value),
      removeItem: (key: string) => void delete items[key],
    }) as Record<string, string>;
    return items;
  };
  const persist = vi.fn(async () => true);
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  vi.stubGlobal("location", { search });
  vi.stubGlobal("localStorage", storage());
  vi.stubGlobal("sessionStorage", storage());
  vi.stubGlobal("navigator", {
    onLine: true,
    languages: ["en"],
    storage: { persist },
  });
  return { window, document, persist };
}

beforeEach(() => void vi.resetModules());
afterEach(async () => {
  await settle();
  setClock(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("does nothing while a page is prerendered", async () => {
  vi.stubGlobal("window", undefined);
  const { app } = await import("./browser");
  const { session } = await import("../auth/session");
  expect(app).toBeNull();
  expect(session).toBeNull();
});

it("has a session that knows nothing yet while a page is prerendered", async () => {
  vi.stubGlobal("window", undefined);
  vi.stubEnv("NEXT_PUBLIC_AUTH_URL", "https://auth.example.com");
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.example.com");
  const { session } = await import("../auth/session");
  expect(session?.getState().status).toBe("loading");
});

it("opens the example from the address", async () => {
  stubBrowser("?demo=1");
  const { app } = await import("./browser");
  await vi.waitFor(() =>
    expect(app?.getState().groups).toHaveProperty(DEMO_GROUP),
  );
  expect(sessionStorage.getItem("fairbuddy.demo")).toBe("1");
});

it("asks to keep a trial, and warns only about what the next page would not find", async () => {
  const { window, persist } = stubBrowser();
  localStorage.setItem("fairbuddy.mode", "trial");
  const { app } = await import("./browser");
  await vi.waitFor(() => expect(app?.getHome().status).toBe("ready"));
  app!.putProfile(PROFILE);
  app!.createGroup(groupInput());
  expect(persist).toHaveBeenCalled();
  const leave = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const kept = () =>
    Object.keys(localStorage).filter((key) => /^fairbuddy\.trial:/.test(key));
  expect(kept()).toHaveLength(2);
  expect(leave()).toBe(false);
  await vi.waitFor(() => expect(app!.getSync().queue).toEqual([]));
  expect(kept()).toEqual([]);

  Object.getPrototypeOf(localStorage).setItem = () => {
    throw new DOMException("full", "QuotaExceededError");
  };
  app!.createEntry(G, entry());
  expect(leave()).toBe(true);
  await vi.waitFor(() => expect(app!.getSync().queue).toEqual([]));
  expect(leave()).toBe(false);
});

it("loads the page again when another tab has a newer version", async () => {
  stubBrowser();
  const reload = vi.fn();
  Object.assign(location, { reload });
  localStorage.setItem("fairbuddy.mode", "trial");
  const { app } = await import("./browser");
  await vi.waitFor(() => expect(app?.getHome().status).toBe("ready"));
  const { openDatabase } = await import("./database");
  const newer = await openDatabase("fairbuddy.trial", undefined, 2);
  await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  newer.close();
  await deleteDatabase("fairbuddy.trial");
});

it("leaves no copy of a photo in the cache of the browser", async () => {
  stubBrowser();
  vi.stubEnv("NEXT_PUBLIC_AUTH_URL", "https://auth.example.com");
  const fetch = vi.fn(async (url: string) =>
    url.endsWith("gone")
      ? new Response(null, { status: 404 })
      : new Response("jpeg"),
  );
  vi.stubGlobal("fetch", fetch);
  const { download } = await import("./browser");
  expect(await (await download("https://images/1")).text()).toBe("jpeg");
  expect(fetch).toHaveBeenCalledWith("https://images/1", {
    credentials: "omit",
    cache: "no-store",
  });
  await expect(download("https://images/gone")).rejects.toThrow("404");
});

it("looks after the notifications only where somebody has allowed them", async () => {
  const { document, window } = stubBrowser();
  const syncPush = vi.fn(async () => undefined);
  vi.doMock("../push", () => ({ syncPush }));
  vi.stubGlobal("Notification", { permission: "default" });
  await import("./browser");
  await settle();
  expect(syncPush).not.toHaveBeenCalled();
  vi.stubGlobal("Notification", { permission: "granted" });
  // Nothing is lost when it does not work.
  syncPush.mockRejectedValueOnce(new Error("offline"));
  window.dispatchEvent(new Event("focus"));
  await vi.waitFor(() => expect(syncPush).toHaveBeenCalledTimes(1));

  Object.assign(document, {
    documentElement: { dataset: {} },
    querySelectorAll: () => [],
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const { setPrefs } = await import("../prefs");
  setPrefs({ lang: "de" });
  await vi.waitFor(() => expect(syncPush).toHaveBeenCalledTimes(2));

  // At every start, whoever is signed in: here nobody can be.
  vi.resetModules();
  await import("./browser");
  await vi.waitFor(() => expect(syncPush).toHaveBeenCalledTimes(3));
  expect(syncPush).toHaveBeenLastCalledWith(null);
  vi.doUnmock("../push");
});

it("signs in, sends after coming back, and stops offline", async () => {
  const { window, document } = stubBrowser();
  const API = "https://api.example.com";
  vi.stubEnv("NEXT_PUBLIC_AUTH_URL", "https://auth.example.com");
  vi.stubEnv("NEXT_PUBLIC_API_URL", API);
  vi.stubEnv("NEXT_PUBLIC_USER_POOL_CLIENT_ID", "client");
  const server = createTrialApi(memoryDatabase());
  await server.putProfile(PROFILE);
  await server.createGroup(groupInput());
  let isDown = false;
  const fetch = vi.fn(async (url: string, init: RequestInit) => {
    if (isDown) throw new TypeError("Failed to fetch");
    if (url.startsWith("https://auth")) {
      const AccessToken = `a.${btoa('{"sub":"ada"}')}.b`;
      return Response.json({
        AuthenticationResult: {
          AccessToken,
          RefreshToken: "secret",
          ExpiresIn: 1800,
        },
      });
    }
    if (url === `${API}/home`) return Response.json(await server.getHome());
    const body = JSON.parse(String(init.body ?? "null")) as never;
    return Response.json(await server.createEntry(G, body), { status: 201 });
  });
  vi.stubGlobal("fetch", fetch);
  const { app } = await import("./browser");
  const { session } = await import("../auth/session");
  await session!.signIn("ada@example.com", "password", false);
  await vi.waitFor(() => expect(app!.getState().groups).toHaveProperty(G));

  isDown = true;
  app!.createEntry(G, entry({ title: "Pizza" }));
  await vi.waitFor(() => expect(app!.getSync().online).toBe(false));
  isDown = false;
  window.dispatchEvent(new Event("online"));
  await vi.waitFor(() => expect(app!.getSync().queue).toEqual([]));
  expect((await server.listEntries(G, {})).items).toHaveLength(1);
  expect(app!.getSync().online).toBe(true);

  // Never anywhere but in the header and in the body to the sign-in service.
  for (const [url] of fetch.mock.calls) expect(url).not.toContain("secret");

  isDown = true;
  app!.createEntry(G, entry({ title: "Taxi" }));
  await vi.waitFor(() => expect(app!.getSync().queue[0]).toBeDefined());
  await settle();
  isDown = false;
  document.visibilityState = "hidden";
  document.dispatchEvent(new Event("visibilitychange"));
  document.visibilityState = "visible";
  document.dispatchEvent(new Event("visibilitychange"));
  await vi.waitFor(() => expect(app!.getSync().queue).toEqual([]));
  await app!.signedOut();
  expect(session!.getState().status).toBe("signed-out");
});
