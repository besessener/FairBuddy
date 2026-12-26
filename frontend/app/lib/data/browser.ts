import { session } from "../auth/session";
import { subscribePrefs } from "../prefs";
import { applyUpdate } from "../update";
import { App } from "./app";
import { exclusiveIn, openChannel } from "./tabs";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

export async function download(url: string): Promise<Blob> {
  // What stays on this device is for the app to decide, and signing out deletes it. The browser would keep a copy.
  const init = { credentials: "omit", cache: "no-store" } as const;
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`picture: ${response.status}`);
  return response.blob();
}

/** Also when nobody is signed in: a sign-out that was cut off can have left something. */
function syncPush(): void {
  if (globalThis.Notification?.permission !== "granted") return;
  void import("../push")
    .then((push) => push.syncPush(session))
    .catch(() => undefined);
}

/** Connects the app with this browser and opens what it was left with. */
function startApp(): App {
  const app = new App({
    session,
    createCloud: async (ports) => {
      const { createHttpApi } = await import("./http");
      return createHttpApi({ baseUrl: API_URL, ...ports });
    },
    // Reading the property itself can throw when storage is blocked.
    local: {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
      removeItem: (key) => localStorage.removeItem(key),
      keys: () => Object.keys(localStorage),
    },
    tab: {
      getItem: (key) => sessionStorage.getItem(key),
      setItem: (key, value) => sessionStorage.setItem(key, value),
      removeItem: (key) => sessionStorage.removeItem(key),
    },
    search: location.search,
    isOnline: () => navigator.onLine,
    now: () => Date.now(),
    exclusive: exclusiveIn("fairbuddy.queue"),
    channel: openChannel("fairbuddy.data"),
    persist: () => void navigator.storage?.persist?.().catch(() => undefined),
    reload: applyUpdate,
    download,
    endPush: async () => (await import("../push")).endPush(),
  });

  const refresh = () => {
    void app.refresh();
    syncPush();
  };
  window.addEventListener("online", refresh);
  window.addEventListener("offline", refresh);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });
  window.addEventListener("focus", refresh);
  window.addEventListener("beforeunload", (event) => {
    if (app.hasUnsaved()) event.preventDefault();
  });
  // The server writes the messages in the language of the device.
  subscribePrefs(syncPush);
  session?.subscribe(syncPush);
  syncPush();
  void app.start();
  return app;
}

/** Null while a page is prerendered. */
export const app: App | null =
  typeof window === "undefined" ? null : startApp();
