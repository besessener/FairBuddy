import { spawn } from "node:child_process";
import { rm } from "node:fs/promises";

import { chromium } from "@playwright/test";

/**
 * Chromium with nothing attached to it. Playwright is also attached to the service worker, which can keep an old
 * version alive that would otherwise have gone. Leads to `address` until the returned function is called.
 */
export function openPlain(address: string, profile: string) {
  const browser = spawn(
    process.env.CHROMIUM_PATH ?? chromium.executablePath(),
    [
      "--headless=new",
      "--no-sandbox",
      "--no-first-run",
      "--disable-popup-blocking",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
      `--user-data-dir=${profile}`,
      address,
    ],
    { stdio: "ignore" },
  );
  const gone = new Promise((resolve) => browser.once("close", resolve));
  return async () => {
    browser.kill();
    await gone;
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  };
}

export interface Visit {
  /** The new version is in charge and nothing of the old one is left. */
  isNew: boolean;
  text: string;
}

/**
 * Runs in a page beside the app: opens it, lets a new version arrive, closes it and opens it again. Several times,
 * because the old version does not always hang on.
 */
export async function closeAndReturn(
  rounds: number,
  site: string,
): Promise<void> {
  const APP = `${site}groups/`;
  const wait = (ms: number) =>
    new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (isTrue: () => unknown, patience = 10_000) => {
    const end = Date.now() + patience;
    while (Date.now() < end) {
      try {
        if (await isTrue()) return true;
      } catch {
        // The window is between two pages.
      }
      await wait(25);
    }
    return false;
  };
  const workers = navigator.serviceWorker;
  const known = () => workers.getRegistration(site);
  const open = async () => {
    const app = window.open(APP, "", "width=400,height=800")!;
    // Before the app itself is there, the window must not be asked for its worker.
    const isThere = () =>
      app.location.pathname === APP && app.document.querySelector("main h1");
    await until(isThere);
    return { app, isThere };
  };

  // Without a base path this page is inside the app, whose worker would never be without a page. This one keeps it out.
  await workers.register("sw.js");
  localStorage.setItem("fairbuddy.mode", "trial");
  const visits: Visit[] = [];
  for (let round = 0; round < rounds; round += 1) {
    await (await known())?.unregister();
    for (const name of await caches.keys()) await caches.delete(name);
    await fetch("/version?old");

    const first = await open();
    await until(() => first.app.navigator.serviceWorker.controller);
    await fetch("/version?new");
    first.app.location.reload();
    await until(async () => (await known())?.waiting);
    first.app.close();

    const { app, isThere } = await open();
    const isNew = await until(
      async () =>
        isThere() &&
        (await caches.keys()).join() === "fairbuddy-next" &&
        app.navigator.serviceWorker.controller?.state === "activated",
    );
    // It may be on its way to itself once more.
    let text = "";
    await until(() => isThere() && (text = app.document.body.innerText));
    visits.push({ isNew, text });
    app.close();
  }
  await fetch("/visits", { method: "POST", body: JSON.stringify(visits) });
}
