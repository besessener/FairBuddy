import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SessionState } from "./auth/session";
import {
  answerPush,
  hasAnsweredPush,
  PUSH_MARK,
  pushState,
  readMark,
  subscribePush,
  writeMark,
} from "./pushMemory";

const state = vi.hoisted(() => ({ stays: true }) as SessionState);
vi.mock("./auth/session", () => ({ session: { getState: () => state } }));

let items: Map<string, string>;
let isBlocked: boolean;
let page: EventTarget;

/** A browser that can do everything, except for what is given. */
function browser({
  permission = "granted",
  navigator = {},
  window = {},
}: { permission?: string; navigator?: object; window?: object } = {}) {
  const able = { PushManager: class {}, Notification: class {} };
  vi.stubGlobal("Notification", { permission });
  vi.stubGlobal("navigator", { serviceWorker: {}, ...navigator });
  vi.stubGlobal("window", { ...able, ...window });
}

beforeEach(() => {
  items = new Map();
  isBlocked = false;
  state.stays = true;
  const check = () => {
    if (isBlocked) throw new DOMException("no", "SecurityError");
  };
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (check(), items.get(key) ?? null),
    setItem: (key: string, value: string) => (check(), items.set(key, value)),
    removeItem: (key: string) => (check(), items.delete(key)),
  });
  page = new EventTarget();
  vi.stubGlobal("document", page);
  vi.stubGlobal("addEventListener", page.addEventListener.bind(page));
  vi.stubGlobal("removeEventListener", page.removeEventListener.bind(page));
  vi.stubEnv("NEXT_PUBLIC_PUSH_KEY", "key");
  browser();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("the state", () => {
  it("is on with a permission and a registration", () => {
    expect(pushState()).toBe("off");
    writeMark("https://push.example.com/1 en 7");
    expect(pushState()).toBe("on");
    browser({ permission: "default" });
    expect(pushState()).toBe("off");
  });

  it("needs somebody who stays signed in", () => {
    writeMark("mark");
    state.stays = false;
    expect(pushState()).toBe("visit");
  });

  it("is blocked, whoever is signed in", () => {
    state.stays = false;
    browser({ permission: "denied" });
    expect(pushState()).toBe("blocked");
  });

  /** `in` finds what is there but undefined, too. */
  const without = (name: string) => {
    browser();
    const rest = { ...window } as Record<string, unknown>;
    delete rest[name];
    vi.stubGlobal("window", rest);
  };

  it("asks for the home screen on an iPhone", () => {
    without("PushManager");
    vi.stubGlobal("navigator", { serviceWorker: {}, standalone: false });
    expect(pushState()).toBe("install");
    vi.stubGlobal("navigator", { serviceWorker: {}, standalone: true });
    expect(pushState()).toBe("none");
  });

  it("is nothing where it cannot work", () => {
    without("PushManager");
    expect(pushState()).toBe("none");
    without("Notification");
    expect(pushState()).toBe("none");
    browser({ navigator: { serviceWorker: undefined } });
    expect(pushState()).toBe("none");
    browser();
    vi.stubEnv("NEXT_PUBLIC_PUSH_KEY", "");
    expect(pushState()).toBe("none");
  });
});

describe("the memory", () => {
  it("tells whoever listens, also about other tabs and a visit elsewhere", () => {
    const listener = vi.fn();
    const stop = subscribePush(listener);
    writeMark("mark");
    expect(items.get(PUSH_MARK)).toBe("mark");
    expect(readMark()).toBe("mark");
    expect(listener).toHaveBeenCalledTimes(1);
    page.dispatchEvent(new Event("storage"));
    page.dispatchEvent(new Event("visibilitychange"));
    expect(listener).toHaveBeenCalledTimes(3);
    stop();
    writeMark(null);
    page.dispatchEvent(new Event("storage"));
    page.dispatchEvent(new Event("visibilitychange"));
    expect(listener).toHaveBeenCalledTimes(3);
    expect(items.size).toBe(0);
  });

  it("remembers that somebody has decided", () => {
    expect(hasAnsweredPush()).toBe(false);
    answerPush();
    expect(hasAnsweredPush()).toBe(true);
  });

  it("does without storage", () => {
    isBlocked = true;
    writeMark("mark");
    answerPush();
    expect(readMark()).toBeNull();
    expect(hasAnsweredPush()).toBe(false);
  });
});
