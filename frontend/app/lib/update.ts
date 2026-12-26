import { withBasePath } from "./basePath";

const RELOADED = "fairbuddy.reloaded";
const HOUR = 60 * 60 * 1000;
/** Usually the new version is in charge within a few milliseconds. */
const SOON = 1000;
const PATIENCE = 3000;

const listeners = new Set<() => void>();
let ready = false;
let registration: ServiceWorkerRegistration | undefined;

export function updateReady(): boolean {
  return ready;
}

export function subscribeUpdate(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setReady(): void {
  ready = true;
  listeners.forEach((listener) => listener());
}

const isTyping = () =>
  document.activeElement?.matches("input, textarea") ?? false;

/** Starts the waiting version, or only reloads if another tab has done that already. */
export function applyUpdate(): void {
  const reload = () => location.reload();
  const waiting = registration?.waiting;
  if (!waiting) return reload();
  navigator.serviceWorker.addEventListener("controllerchange", reload, {
    once: true,
  });
  // Chromium sometimes keeps the old version until its last page is left. A reload does that.
  setTimeout(reload, SOON);
  waiting.postMessage("activate");
}

/**
 * Pages like the one for signing in are not kept by the worker. They are as new as the site, and
 * an old worker would lead from there into the old version.
 */
async function isNewerThanWorker(): Promise<boolean> {
  return !(await caches.match(location.pathname, { ignoreSearch: true }));
}

function whenInstalled(
  { waiting, installing }: ServiceWorkerRegistration,
  found: (worker: ServiceWorker) => void,
): void {
  if (waiting) found(waiting);
  installing?.addEventListener("statechange", () => {
    if (installing.state === "installed") found(installing);
  });
}

/**
 * On the first visit the page is there before the worker, which does not see its scripts. One that is on its way when
 * the worker takes over is seen by neither, so this names each of them as it arrives.
 */
function keepLoaded(workers: ServiceWorkerContainer): void {
  const [start] = performance.getEntriesByType("navigation");
  // Above 0 when a worker has given out this page.
  if ((start as PerformanceNavigationTiming | undefined)?.workerStart) return;
  new PerformanceObserver((list) => {
    const keep = list
      .getEntries()
      .map(({ name }) => name)
      .filter((name) => name.includes("/_next/static/"));
    if (keep.length === 0) return;
    void workers.ready.then(({ active }) => active?.postMessage({ keep }));
  }).observe({ type: "resource", buffered: true });
}

/** The start of a page kept by the worker `first`: nobody can have typed much yet, so another version just takes over. */
function takeOver(first: ServiceWorker, waiting?: ServiceWorker | null): void {
  const workers = navigator.serviceWorker;
  let isEarly = true;
  const changed = () => {
    if (isEarly && !isTyping()) location.reload();
    else setReady();
  };
  if (workers.controller !== first) return changed();
  workers.addEventListener("controllerchange", changed, { once: true });
  waiting?.postMessage("activate");
  setTimeout(() => {
    isEarly = false;
    if (!waiting || registration?.waiting !== waiting) return;
    // See `applyUpdate`. Another open page can hold the old version even then, so only once.
    if (isTyping() || !reloadOnce()) setReady();
  }, SOON);
}

/**
 * Registers the service worker. A version that was already waiting starts at once, because nobody
 * can have typed anything yet; one that arrives later only sets `updateReady()`.
 */
export async function startUpdates(): Promise<void> {
  const workers = navigator.serviceWorker;
  // Absent without HTTPS and in some private windows. Turbopack believes it is always there and leaves out `!workers`.
  if (workers === undefined) return;
  keepLoaded(workers);

  const scope = withBasePath("/");
  registration = await workers.getRegistration(scope);

  // Without a controller this is the first visit and nothing is old.
  let found: (worker: ServiceWorker) => void = () => {};
  const { controller } = workers;
  if (controller) {
    if (await isNewerThanWorker()) {
      found = (worker) => worker.postMessage("activate");
    } else {
      const { waiting } = registration ?? {};
      found = (worker) => worker !== waiting && setReady();
      takeOver(controller, waiting);
    }
  }
  if (document.readyState !== "complete") {
    await new Promise((resolve) =>
      addEventListener("load", resolve, { once: true }),
    );
  }
  const current = await workers.register(withBasePath("/sw.js"), {
    scope,
    updateViaCache: "none",
  });
  registration = current;
  // It may have finished installing while this page was loading.
  whenInstalled(current, found);
  current.addEventListener("updatefound", () => whenInstalled(current, found));

  let checked = Date.now();
  addEventListener("focus", () => {
    if (Date.now() - checked < HOUR) return;
    checked = Date.now();
    // Offline is no reason to complain.
    current.update().catch(() => {});
  });
}

/** Resolves once a newer version is installed and waiting, or when there is none. */
async function newest(): Promise<void> {
  const found = await registration?.update().then(
    () => registration!.installing,
    () => null,
  );
  if (!found) return;
  await new Promise<void>((resolve) => {
    found.addEventListener("statechange", () => resolve(), { once: true });
    setTimeout(resolve, PATIENCE);
  });
}

/** After a deploy the old files are gone; a reload brings the new ones. */
export function isChunkError(error: unknown): boolean {
  return error instanceof Error && error.name === "ChunkLoadError";
}

/** Once per version and tab, so that a file that stays missing cannot cause a loop. */
export function canReload(): boolean {
  try {
    return sessionStorage.getItem(RELOADED) !== process.env.NEXT_PUBLIC_VERSION;
  } catch {
    return false;
  }
}

export function reloadOnce(): boolean {
  if (!canReload()) return false;
  try {
    sessionStorage.setItem(RELOADED, process.env.NEXT_PUBLIC_VERSION!);
  } catch {
    return false;
  }
  // With the old worker the reload would bring the old pages again.
  void newest().finally(() => location.reload());
  return true;
}

/** Gets a part that was missing offline, unless somebody is typing next to it. */
export function reloadWhenOnline(): () => void {
  const reload = () => {
    if (!isTyping()) location.reload();
  };
  addEventListener("online", reload);
  return () => removeEventListener("online", reload);
}

/** For a bug report: no names, amounts or ids. */
export function crashDetails(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : "";
  return [
    `FairBuddy ${process.env.NEXT_PUBLIC_VERSION}`,
    location.pathname,
    text || "Unknown error",
  ].join("\n");
}
