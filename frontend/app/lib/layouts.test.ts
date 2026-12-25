import { afterEach, beforeEach, expect, it, vi } from "vitest";

const desktop = { GroupsDesk: () => null };

let wide: { matches: boolean; change: () => void };
let printing: boolean;

beforeEach(() => {
  vi.resetModules();
  vi.doMock("../desktop", () => desktop);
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

it("falls back to mobile when the desktop code does not load", async () => {
  vi.doMock("../desktop", () => {
    throw new Error("offline");
  });
  wide.matches = true;
  const { getLayout } = await load();
  await vi.waitFor(() => expect(getLayout()).toBe("mobile"));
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
