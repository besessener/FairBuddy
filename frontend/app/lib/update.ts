import { withBasePath } from "./basePath";

const RELOADED = "fairbuddy.reloaded";
const HOUR = 60 * 60 * 1000;
/** Usually the new version is in charge within a few milliseconds. */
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

/** Reloads with the new version, unless that takes so long that somebody may be typing by then. */
function activate(waiting: ServiceWorker): void {
  const workers = navigator.serviceWorker;
  const reload = () => location.reload();
  workers.addEventListener("controllerchange", reload, { once: true });
  setTimeout(
    () => workers.removeEventListener("controllerchange", reload),
    PATIENCE,
  );
  waiting.postMessage("activate");
}

/** Starts the waiting version, or only reloads if another tab has done that already. */
export function applyUpdate(): void {
  const waiting = registration?.waiting;
  if (!waiting) return location.reload();
  activate(waiting);
  // Chromium sometimes keeps the old version until its last page is left. A reload does that.
  setTimeout(() => location.reload(), PATIENCE);
}

function watch(worker: ServiceWorker | null): void {
  worker?.addEventListener("statechange", () => {
    // Without a controller this is the first visit and nothing is old.
    if (worker.state === "installed" && navigator.serviceWorker.controller) {
      setReady();
    }
  });
}

/**
 * Registers the service worker. A version that was already waiting starts at once, because nobody
 * can have typed anything yet; one that arrives later only sets `updateReady()`.
 */
export async function startUpdates(): Promise<void> {
  const workers = navigator.serviceWorker;
  // Absent without HTTPS and in some private windows.
  if (!workers) return;

  const scope = withBasePath("/");
  registration = await workers.getRegistration(scope);
  if (registration?.waiting && workers.controller) {
    activate(registration.waiting);
  }

  if (workers.controller) {
    workers.addEventListener("controllerchange", setReady);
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
  if (current.waiting && workers.controller) setReady();
  watch(current.installing);
  current.addEventListener("updatefound", () => watch(current.installing));

  let checked = Date.now();
  addEventListener("focus", () => {
    if (Date.now() - checked < HOUR) return;
    checked = Date.now();
    // Offline is no reason to complain.
    current.update().catch(() => {});
  });
}

/** After a deploy the old files are gone; a reload brings the new ones. */
export function isChunkError(error: unknown): boolean {
  return error instanceof Error && error.name === "ChunkLoadError";
}

/** Once per version and tab, so that a file that stays missing cannot cause a loop. */
export function reloadOnce(): boolean {
  const version = process.env.NEXT_PUBLIC_VERSION!;
  try {
    if (sessionStorage.getItem(RELOADED) === version) return false;
    sessionStorage.setItem(RELOADED, version);
  } catch {
    return false;
  }
  location.reload();
  return true;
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
