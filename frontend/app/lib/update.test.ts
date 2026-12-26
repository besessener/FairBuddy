import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Module = typeof import("./update");

class FakeWorker extends EventTarget {
  posted: unknown[] = [];
  constructor(public state = "installing") {
    super();
  }
  postMessage(message: unknown) {
    this.posted.push(message);
  }
  become(state: string) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
}

class FakeRegistration extends EventTarget {
  installing: FakeWorker | null = null;
  waiting: FakeWorker | null = null;
  update = vi.fn(async () => {});
  find(worker: FakeWorker) {
    this.installing = worker;
    this.dispatchEvent(new Event("updatefound"));
  }
}

class FakeContainer extends EventTarget {
  controller: object | null = {};
  known: FakeRegistration | undefined;
  registration = new FakeRegistration();
  start!: (worker: FakeWorker) => void;
  ready = new Promise<{ active: FakeWorker }>((resolve) => {
    this.start = (active) => resolve({ active });
  });
  getRegistration = vi.fn(async (scope: string) =>
    scope === "/base/" ? this.known : undefined,
  );
  register = vi.fn<(...sent: unknown[]) => Promise<FakeRegistration>>(
    async () => this.registration,
  );
}

let container: FakeContainer;
let page: EventTarget;
/** The page that the present worker keeps. */
let kept: string;
let reload: ReturnType<typeof vi.fn>;
let update: Module;
let ready: ReturnType<typeof vi.fn<() => void>>;

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_VERSION", "1.2.3");
  vi.doMock("./basePath", () => ({
    withBasePath: (path: string) => `/base${path}`,
  }));
  container = new FakeContainer();
  page = new EventTarget();
  reload = vi.fn();
  vi.stubGlobal("navigator", { serviceWorker: container });
  vi.stubGlobal("location", { reload, pathname: "/base/group/" });
  vi.stubGlobal("document", { readyState: "complete" });
  kept = "/base/group/";
  vi.stubGlobal("caches", {
    match: async (path: string, options: object) =>
      path === kept && "ignoreSearch" in options ? {} : undefined,
  });
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
  watchResources(1);
  update = await import("./update");
  ready = vi.fn<() => void>();
  update.subscribeUpdate(ready);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.doUnmock("./basePath");
});

/** What the browser tells about the page: when a worker started for it, and each file that arrives. */
function watchResources(workerStart: number): (...names: string[]) => void {
  let tell: (list: { getEntries: () => { name: string }[] }) => void = () => {
    throw new Error("Nobody listens");
  };
  vi.stubGlobal("performance", {
    now: () => Date.now(),
    getEntriesByType: (type: string) =>
      type === "navigation" ? [{ workerStart }] : [],
  });
  vi.stubGlobal(
    "PerformanceObserver",
    class {
      constructor(private readonly callback: typeof tell) {}
      observe(options: object) {
        // Without the buffer it would miss what is there already.
        expect(options).toEqual({ type: "resource", buffered: true });
        tell = this.callback;
      }
    },
  );
  return (...names) =>
    tell({ getEntries: () => names.map((name) => ({ name })) });
}

const fire = (target: EventTarget, name: string) =>
  target.dispatchEvent(new Event(name));

/** What this tab remembers. */
const remember = () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
  return kept;
};

describe("startUpdates", () => {
  it("registers the worker without the cache of the browser", async () => {
    await update.startUpdates();
    expect(container.register).toHaveBeenCalledExactlyOnceWith("/base/sw.js", {
      scope: "/base/",
      updateViaCache: "none",
    });
    expect(update.updateReady()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("does nothing where there are no workers", async () => {
    vi.stubGlobal("navigator", {});
    await expect(update.startUpdates()).resolves.toBeUndefined();
  });

  it("waits until the page is loaded", async () => {
    vi.stubGlobal("document", { readyState: "interactive" });
    const started = update.startUpdates();
    await vi.advanceTimersByTimeAsync(10);
    expect(container.register).not.toHaveBeenCalled();
    fire(page, "load");
    await started;
    expect(container.register).toHaveBeenCalledOnce();
  });

  it("starts a version that was waiting already", async () => {
    const waiting = new FakeWorker("installed");
    container.known = container.registration;
    container.registration.waiting = waiting;
    await update.startUpdates();
    expect(waiting.posted).toEqual(["activate"]);
    fire(container, "controllerchange");
    fire(container, "controllerchange");
    expect(update.updateReady()).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("leaves the page once when the old version does not end", async () => {
    const kept = remember();
    container.known = container.registration;
    container.registration.waiting = new FakeWorker("installed");
    await update.startUpdates();
    await vi.advanceTimersByTimeAsync(999);
    expect(reload).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(reload).toHaveBeenCalledOnce();
    expect(kept.size).toBe(1);
    expect(update.updateReady()).toBe(false);

    // Another tab still holds it: this must not go on for ever.
    await update.startUpdates();
    await vi.advanceTimersByTimeAsync(1000);
    expect(reload).toHaveBeenCalledOnce();
    expect(update.updateReady()).toBe(true);
  });

  it("does not reload under somebody who is typing", async () => {
    remember();
    const matches = vi.fn(() => true);
    vi.stubGlobal("document", {
      readyState: "complete",
      activeElement: { matches },
    });
    container.known = container.registration;
    container.registration.waiting = new FakeWorker("installed");
    await update.startUpdates();
    await vi.advanceTimersByTimeAsync(1000);
    fire(container, "controllerchange");
    expect(reload).not.toHaveBeenCalled();
    expect(matches).toHaveBeenCalledWith("input, textarea");
    expect(update.updateReady()).toBe(true);
  });

  it("leaves a waiting version alone when nothing is in charge", async () => {
    const waiting = new FakeWorker("installed");
    container.known = container.registration;
    container.registration.waiting = waiting;
    container.controller = null;
    await update.startUpdates();
    expect(waiting.posted).toEqual([]);
    expect(update.updateReady()).toBe(false);
  });

  it("tells when a new version is installed", async () => {
    await update.startUpdates();
    const worker = new FakeWorker();
    container.registration.find(worker);
    worker.become("activating");
    expect(update.updateReady()).toBe(false);
    worker.become("installed");
    expect(update.updateReady()).toBe(true);
    expect(ready).toHaveBeenCalledOnce();
  });

  it("lets the worker catch up with a page that is newer", async () => {
    kept = "/base/groups/";
    const [early, late] = [new FakeWorker("installed"), new FakeWorker()];
    container.register.mockImplementation(async () => {
      container.registration.waiting = early;
      return container.registration;
    });
    await update.startUpdates();
    container.registration.waiting = null;
    container.registration.find(late);
    expect(late.posted).toEqual([]);
    late.become("installed");
    expect([early.posted, late.posted]).toEqual([["activate"], ["activate"]]);
    fire(container, "controllerchange");
    expect(update.updateReady()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("follows a version that is installing already", async () => {
    const worker = new FakeWorker();
    container.registration.installing = worker;
    await update.startUpdates();
    worker.become("installed");
    expect(update.updateReady()).toBe(true);
  });

  it("says nothing on the first visit", async () => {
    container.controller = null;
    const worker = new FakeWorker();
    container.registration.installing = worker;
    await update.startUpdates();
    worker.become("installed");
    fire(container, "controllerchange");
    expect(update.updateReady()).toBe(false);
  });

  it("names every script of a page that came before the worker, also the late ones", async () => {
    container.controller = null;
    const arrive = watchResources(0);
    await update.startUpdates();
    arrive(
      "https://a.example/base/_next/static/chunks/1.js",
      "https://api.example/v1/home",
    );
    arrive("https://api.example/v1/activity");
    const worker = new FakeWorker("activated");
    container.controller = worker;
    fire(container, "controllerchange");
    container.start(worker);
    // It was on its way when the worker took over.
    arrive("https://a.example/base/_next/static/chunks/2.js");
    await vi.advanceTimersByTimeAsync(0);
    expect(worker.posted).toEqual([
      { keep: ["https://a.example/base/_next/static/chunks/1.js"] },
      { keep: ["https://a.example/base/_next/static/chunks/2.js"] },
    ]);
  });

  it("names nothing when the worker has given out the page", async () => {
    const arrive = watchResources(2.6);
    await update.startUpdates();
    expect(arrive).toThrow("Nobody listens");
  });

  it("notices who took over while it was looking", async () => {
    const started = update.startUpdates();
    await Promise.resolve();
    container.controller = {};
    await started;
    expect(reload).toHaveBeenCalledOnce();
  });

  it("just reloads when another version takes over at the start", async () => {
    await update.startUpdates();
    vi.advanceTimersByTime(999);
    fire(container, "controllerchange");
    expect(reload).toHaveBeenCalledOnce();
    expect(update.updateReady()).toBe(false);
  });

  it("tells when another tab has started the new version", async () => {
    await update.startUpdates();
    vi.advanceTimersByTime(1000);
    fire(container, "controllerchange");
    expect(update.updateReady()).toBe(true);
    expect(reload).not.toHaveBeenCalled();
  });

  it("stops telling who has left", async () => {
    const leave = update.subscribeUpdate(ready);
    leave();
    await update.startUpdates();
    vi.advanceTimersByTime(1000);
    fire(container, "controllerchange");
    expect(update.updateReady()).toBe(true);
    expect(ready).not.toHaveBeenCalled();
  });

  it("looks for a new version on focus, at most hourly", async () => {
    const { registration } = container;
    registration.update.mockRejectedValue(new Error("offline"));
    await update.startUpdates();
    const hour = 60 * 60 * 1000;
    vi.advanceTimersByTime(hour - 1);
    fire(page, "focus");
    expect(registration.update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    fire(page, "focus");
    fire(page, "focus");
    expect(registration.update).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(hour);
    fire(page, "focus");
    expect(registration.update).toHaveBeenCalledTimes(2);
  });
});

describe("applyUpdate", () => {
  it("starts the waiting version and reloads once it is in charge", async () => {
    await update.startUpdates();
    vi.advanceTimersByTime(1000);
    const waiting = new FakeWorker("installed");
    container.registration.waiting = waiting;
    update.applyUpdate();
    expect(waiting.posted).toEqual(["activate"]);
    expect(reload).not.toHaveBeenCalled();
    fire(container, "controllerchange");
    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads anyway when the old version does not end", async () => {
    await update.startUpdates();
    container.registration.waiting = new FakeWorker("installed");
    update.applyUpdate();
    vi.advanceTimersByTime(999);
    expect(reload).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("only reloads when another tab was faster", async () => {
    await update.startUpdates();
    update.applyUpdate();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads without a registration", () => {
    update.applyUpdate();
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe("after a deploy", () => {
  const missing = Object.assign(new Error("gone"), { name: "ChunkLoadError" });

  it("knows a missing file", () => {
    expect(update.isChunkError(missing)).toBe(true);
    expect(update.isChunkError(new Error("ChunkLoadError"))).toBe(false);
    expect(update.isChunkError({ name: "ChunkLoadError" })).toBe(false);
  });

  it("reloads once per version", async () => {
    const kept = remember();
    expect(update.reloadOnce()).toBe(true);
    expect(kept).toEqual(new Map([["fairbuddy.reloaded", "1.2.3"]]));
    expect(update.reloadOnce()).toBe(false);
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledOnce();
    vi.stubEnv("NEXT_PUBLIC_VERSION", "1.2.4");
    expect(update.reloadOnce()).toBe(true);
  });

  it("waits with the reload until the new version is installed", async () => {
    remember();
    await update.startUpdates();
    const { registration } = container;
    const worker = new FakeWorker();
    registration.update.mockImplementation(async () => {
      registration.installing = worker;
    });
    update.reloadOnce();
    await vi.advanceTimersByTimeAsync(2999);
    expect(reload).not.toHaveBeenCalled();
    worker.become("installed");
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("does not wait forever for the new version", async () => {
    remember();
    await update.startUpdates();
    container.registration.installing = new FakeWorker();
    update.reloadOnce();
    await vi.advanceTimersByTimeAsync(3000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("reloads at once when it cannot look for a new version", async () => {
    remember();
    await update.startUpdates();
    container.registration.installing = new FakeWorker();
    container.registration.update.mockRejectedValue(new Error("offline"));
    update.reloadOnce();
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).toHaveBeenCalledOnce();
  });

  it("does not reload when it could not remember that", () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(update.reloadOnce()).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });
});

it("gets what was missing offline once the connection is back", () => {
  let isTyping = false;
  vi.stubGlobal("document", { activeElement: { matches: () => isTyping } });
  const stop = update.reloadWhenOnline();
  expect(reload).not.toHaveBeenCalled();
  isTyping = true;
  fire(page, "online");
  expect(reload).not.toHaveBeenCalled();
  isTyping = false;
  fire(page, "online");
  expect(reload).toHaveBeenCalledOnce();
  stop();
  fire(page, "online");
  expect(reload).toHaveBeenCalledOnce();
});

it("describes a crash without private data", () => {
  expect(update.crashDetails(new TypeError("x is null"))).toBe(
    "FairBuddy 1.2.3\n/base/group/\nTypeError: x is null",
  );
  expect(update.crashDetails("secret")).toBe(
    "FairBuddy 1.2.3\n/base/group/\nUnknown error",
  );
});
