import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Module = typeof import("./navigate");

/** A history that travels later, like the one of a browser. */
class FakeHistory {
  entries: { state: unknown; url: string }[] = [{ state: null, url: "/base" }];
  index = 0;
  listeners = new Map<() => void, boolean>();

  get state() {
    return this.entries[this.index]!.state;
  }
  get url() {
    return this.entries[this.index]!.url;
  }
  pushState(state: unknown, _: string, url = this.url) {
    this.entries = [...this.entries.slice(0, this.index + 1), { state, url }];
    this.index += 1;
  }
  replaceState(state: unknown, _: string, url = this.url) {
    this.entries[this.index] = { state, url };
  }
  go(steps: number) {
    setTimeout(() => {
      this.index += steps;
      if (this.index < 0) throw new Error("left the app");
      for (const [listener, once] of [...this.listeners]) {
        if (once) this.listeners.delete(listener);
        listener();
      }
    }, 5);
  }
}

let page: FakeHistory;
let nav: Module;
const settle = () => vi.advanceTimersByTimeAsync(20);

beforeEach(async () => {
  vi.useFakeTimers();
  page = new FakeHistory();
  vi.stubGlobal("history", page);
  vi.stubGlobal(
    "addEventListener",
    (type: string, listener: () => void, options?: { once: boolean }) => {
      expect(type).toBe("popstate");
      page.listeners.set(listener, options?.once ?? false);
    },
  );
  vi.stubGlobal("removeEventListener", (_: string, listener: () => void) =>
    page.listeners.delete(listener),
  );
  vi.resetModules();
  nav = await import("./navigate");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("overlays", () => {
  it("open with a step in the history and close by going back", async () => {
    nav.openOverlay("/entry");
    expect(page.url).toBe("/entry");
    expect(page.index).toBe(1);

    const closed = nav.closeOverlay("/base");
    await settle();
    await closed;
    expect(page.url).toBe("/base");
    expect(page.index).toBe(0);
  });

  it("move without a step", async () => {
    nav.openOverlay("/entry1");
    nav.moveOverlay("/entry2");
    expect(page.url).toBe("/entry2");
    expect(page.index).toBe(1);

    void nav.closeOverlay("/base");
    await settle();
    expect(page.index).toBe(0);
  });

  it("know whether they were opened with the address they have", async () => {
    expect(nav.isDirect()).toBe(false);
    nav.openOverlay("/entry");
    expect(nav.isDirect()).toBe(true);
    // A dialog above it changes nothing.
    const remove = nav.pushLayer(() => {});
    remove();
    await settle();
    expect(nav.isDirect()).toBe(true);
    nav.moveOverlay("/edit");
    expect(nav.isDirect()).toBe(false);
  });

  it("opened by a link from outside close by replacing the address", async () => {
    page.entries = [{ state: null, url: "/entry" }];
    nav.moveOverlay("/entry2");

    await nav.closeOverlay("/base");
    expect(page.index).toBe(0);
    expect(page.url).toBe("/base");
    expect(page.entries).toHaveLength(1);
  });

  it("go back once when closed twice", async () => {
    nav.openOverlay("/a");
    nav.openOverlay("/b");
    void nav.closeOverlay("/a");
    void nav.closeOverlay("/a");
    await settle();
    expect(page.url).toBe("/a");

    void nav.closeOverlay("/base");
    await settle();
    expect(page.url).toBe("/base");
  });
});

describe("while the history still travels", () => {
  it("an overlay opens afterwards", async () => {
    nav.pushLayer(vi.fn())();
    await Promise.resolve();
    nav.openOverlay("/entry");
    await settle();
    expect(page.url).toBe("/entry");
    expect(page.index).toBe(1);
  });

  it("an overlay closes afterwards", async () => {
    nav.openOverlay("/entry");
    nav.pushLayer(vi.fn())();
    await Promise.resolve();
    void nav.closeOverlay("/base");
    await settle();
    expect(page.url).toBe("/base");
    expect(page.index).toBe(0);
  });
});

describe("layers", () => {
  it("keep a URL that changed while they were open", async () => {
    const release = nav.pushLayer(vi.fn());
    nav.moveOverlay("/base?q=1");
    nav.moveOverlay("/base?q=2");
    expect(page.url).toBe("/base?q=2");
    release();
    await settle();
    expect(page.index).toBe(0);
    expect(page.url).toBe("/base?q=2");

    nav.pushLayer(vi.fn());
    page.replaceState(page.state, "", "/other");
    page.go(-1);
    await settle();
    expect(page.url).toBe("/base?q=2");
  });

  it("close when the user goes back", async () => {
    const onBack = vi.fn();
    const release = nav.pushLayer(onBack);
    expect(page.index).toBe(1);
    expect(page.url).toBe("/base");

    page.go(-1);
    await settle();
    expect(onBack).toHaveBeenCalledTimes(1);

    release();
    await settle();
    expect(page.index).toBe(0);
  });

  it("remove their step when the dialog closes by itself", async () => {
    const onBack = vi.fn();
    nav.pushLayer(onBack)();
    await settle();
    expect(page.index).toBe(0);
    expect(onBack).not.toHaveBeenCalled();
  });

  it("close only the topmost one", async () => {
    const order: string[] = [];
    nav.pushLayer(() => order.push("lower"));
    nav.pushLayer(() => order.push("upper"));
    page.go(-1);
    await settle();
    expect(order).toEqual(["upper"]);
    page.go(-1);
    await settle();
    expect(order).toEqual(["upper", "lower"]);
  });

  it("hand over their step to a dialog that replaces them", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const release = nav.pushLayer(first);
    release();
    nav.pushLayer(second);
    await settle();
    expect(page.index).toBe(1);
    expect(page.entries).toHaveLength(2);
    expect(second).not.toHaveBeenCalled();

    page.go(-1);
    await settle();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it("wait while the history still travels", async () => {
    const release = nav.pushLayer(vi.fn());
    release();
    await Promise.resolve();
    const onBack = vi.fn();
    nav.pushLayer(onBack);
    await settle();
    expect(onBack).not.toHaveBeenCalled();
    expect(page.index).toBe(1);

    page.go(-1);
    await settle();
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it("never enter when removed while the history still travels", async () => {
    nav.pushLayer(vi.fn())();
    await Promise.resolve();
    nav.pushLayer(vi.fn())();
    await settle();
    expect(page.index).toBe(0);
    expect(page.entries.length).toBeLessThanOrEqual(2);
  });

  it("use an entry from before a reload again", () => {
    page.entries = [
      { state: null, url: "/base" },
      { state: { overlay: true, layer: "old" }, url: "/new" },
    ];
    page.index = 1;
    nav.pushLayer(vi.fn());
    expect(page.index).toBe(1);
    expect(page.state).toMatchObject({ overlay: true });
    expect(page.state).not.toMatchObject({ layer: "old" });
  });

  it("close together with the overlay below them", async () => {
    const onBack = vi.fn();
    nav.openOverlay("/new");
    const release = nav.pushLayer(onBack);
    void nav.closeOverlay("/base");
    await settle();
    release();
    await settle();
    expect(page.url).toBe("/base");
    expect(page.index).toBe(0);
    expect(onBack).not.toHaveBeenCalled();
  });

  it("close together with an overlay that came from outside", async () => {
    page.entries = [{ state: null, url: "/new" }];
    nav.pushLayer(vi.fn());
    const closed = nav.closeOverlay("/base");
    await settle();
    await closed;
    expect(page.url).toBe("/base");
    expect(page.index).toBe(0);
  });

  it("lead out of the overlay when Back closes its dialog", async () => {
    nav.openOverlay("/new");
    nav.pushLayer(() => void nav.closeOverlay("/base"));
    page.go(-1);
    await settle();
    expect(page.url).toBe("/base");
    expect(page.index).toBe(0);
  });

  it("all close before a link leads elsewhere", async () => {
    const closed = vi.fn();
    expect(nav.hasLayers()).toBe(false);
    nav.pushLayer(closed);
    nav.pushLayer(closed);
    expect(nav.hasLayers()).toBe(true);
    const done = nav.closeLayers();
    await settle();
    await done;
    expect(closed).toHaveBeenCalledTimes(2);
    expect(page.index).toBe(0);

    await nav.closeLayers();
    expect(page.index).toBe(0);
  });

  it("are closed only when an overlay that ends with its dialog is closed, too", async () => {
    nav.openOverlay("/settle");
    nav.pushLayer(async () => {
      // It moves away first.
      await new Promise((resolve) => setTimeout(resolve, 160));
      void nav.closeOverlay("/base");
    });
    const url = nav.closeLayers().then(() => page.url);
    await vi.advanceTimersByTimeAsync(200);
    expect(await url).toBe("/base");
    expect(page.index).toBe(0);
  });
});
