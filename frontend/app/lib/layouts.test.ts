import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const reloadOnce = vi.fn<() => boolean>();
const desktop = { GroupsDesk: () => null };

let wide: { matches: boolean; change: () => void };
let printing: boolean;

beforeEach(() => {
  vi.resetModules();
  vi.doMock("../desktop", () => desktop);
  vi.doMock("./update", () => ({ reloadOnce }));
  reloadOnce.mockReset().mockReturnValue(true);
  vi.stubGlobal("navigator", { onLine: true });
  wide = { matches: false, change: () => {} };
  printing = false;
  vi.stubGlobal("window", {});
  vi.stubGlobal("matchMedia", (query: string) => {
    if (query === "print") return { matches: printing };
    expect(query).toBe("(min-width: 64rem)");
    return {
      get matches() {
        return wide.matches;
      },
      addEventListener: (type: string, listener: () => void) => {
        expect(type).toBe("change");
        wide.change = listener;
      },
    };
  });
});
afterEach(() => vi.unstubAllGlobals());

const load = () => import("./layouts");

it("is mobile at once on a narrow screen", async () => {
  const { getLayout } = await load();
  expect(getLayout()).toBe("mobile");
});

it("is unknown on a wide screen until the desktop code is there", async () => {
  wide.matches = true;
  const { getLayout, getDesktop, subscribeLayout } = await load();
  const listener = vi.fn();
  subscribeLayout(listener);
  expect(getLayout()).toBeUndefined();
  await vi.waitFor(() => expect(getLayout()).toBe("desktop"));
  expect(listener).toHaveBeenCalledTimes(1);
  expect(getDesktop().GroupsDesk).toBe(desktop.GroupsDesk);
});

describe("when the desktop code does not load", () => {
  beforeEach(() => {
    vi.doMock("../desktop", () => {
      throw new Error("not found");
    });
  });

  it("starts again once, because the files may be gone after a deploy", async () => {
    wide.matches = true;
    const { getLayout } = await load();
    await vi.waitFor(() => expect(reloadOnce).toHaveBeenCalledTimes(1));
    expect(getLayout()).toBeUndefined();
  });

  it("falls back to mobile when that did not help", async () => {
    reloadOnce.mockReturnValue(false);
    wide.matches = true;
    const { getLayout } = await load();
    await vi.waitFor(() => expect(getLayout()).toBe("mobile"));
  });

  it("falls back to mobile when offline", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    wide.matches = true;
    const { getLayout } = await load();
    await vi.waitFor(() => expect(getLayout()).toBe("mobile"));
    expect(reloadOnce).not.toHaveBeenCalled();
  });

  it("does not reload under somebody who widens the window", async () => {
    const { getLayout } = await load();
    wide.matches = true;
    wide.change();
    await vi.dynamicImportSettled();
    expect(getLayout()).toBe("mobile");
    expect(reloadOnce).not.toHaveBeenCalled();
  });
});

it("follows the window and keeps mobile until desktop is loaded", async () => {
  const { getLayout, subscribeLayout } = await load();
  const listener = vi.fn();
  const stop = subscribeLayout(listener);

  wide.matches = true;
  wide.change();
  expect(getLayout()).toBe("mobile");
  await vi.waitFor(() => expect(getLayout()).toBe("desktop"));

  wide.matches = false;
  wide.change();
  expect(getLayout()).toBe("mobile");
  expect(listener).toHaveBeenCalledTimes(2);

  stop();
  wide.change();
  expect(listener).toHaveBeenCalledTimes(2);
});

it("stays mobile when the window got narrow while loading", async () => {
  const { getLayout } = await load();
  wide.matches = true;
  wide.change();
  wide.matches = false;
  wide.change();
  await vi.dynamicImportSettled();
  expect(getLayout()).toBe("mobile");
});

it("ignores the width of paper", async () => {
  wide.matches = true;
  const { getLayout } = await load();
  await vi.waitFor(() => expect(getLayout()).toBe("desktop"));
  wide.matches = false;
  printing = true;
  wide.change();
  expect(getLayout()).toBe("desktop");
});

it("does nothing while prerendering", async () => {
  vi.unstubAllGlobals();
  const { getLayout } = await load();
  expect(getLayout()).toBeUndefined();
});
