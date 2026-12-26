import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bootScript } from "./boot";

type PrefsModule = typeof import("./prefs");

function browser({
  stored = null as string | null,
  dark = false,
  languages = ["en-GB"],
  blocked = false,
  path = "/FairBuddy/groups/",
  search = "",
  items = {} as Record<string, string>,
  tab = {} as Record<string, string>,
} = {}) {
  const storage = new Map(Object.entries(items));
  if (stored !== null) storage.set("fairbuddy.prefs", stored);
  const root = { lang: "", dataset: {} as Record<string, string | undefined> };
  const bars = [{ content: "#ffffff" }, { content: "#0a0a0b" }];
  const scheme = {
    matches: dark,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  const replace = vi.fn();
  const globals = {
    document: {
      documentElement: root,
      querySelectorAll: (selector: string) =>
        selector === "meta[name=theme-color]" ? bars : [],
    },
    navigator: { languages },
    matchMedia: vi.fn(() => scheme),
    location: { pathname: path, search, replace },
    sessionStorage: { getItem: (key: string) => tab[key] ?? null },
    localStorage: {
      getItem: (key: string) => {
        if (blocked) throw new Error("blocked");
        return storage.get(key) ?? null;
      },
      setItem: (key: string, value: string) => {
        if (blocked) throw new Error("blocked");
        storage.set(key, value);
      },
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  return { globals, root, bars, scheme, storage, replace };
}

type Options = Parameters<typeof browser>[0];

async function load(options?: Options) {
  const env = browser(options);
  for (const [name, value] of Object.entries(env.globals)) {
    vi.stubGlobal(name, value);
  }
  vi.resetModules();
  const prefs: PrefsModule = await import("./prefs");
  return { ...env, prefs };
}

const DEFAULTS = {
  lang: null,
  theme: "system",
  accent: "marigold",
  density: "comfortable",
  nav: null,
  keys: true,
  haptics: true,
  stay: false,
};

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/FairBuddy"));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("reading", () => {
  it("starts with the defaults", async () => {
    const { prefs } = await load();
    expect(prefs.getPrefs()).toEqual(DEFAULTS);
    expect(prefs.getServerPrefs()).toEqual(DEFAULTS);
  });

  it("suggests to stay signed in where no other site shares the address", async () => {
    vi.stubEnv("NEXT_PUBLIC_HOSTING", "aws");
    const { prefs } = await load();
    expect(prefs.getPrefs()).toEqual({ ...DEFAULTS, stay: true });
    const chosen = await load({ stored: '{"stay":false}' });
    expect(chosen.prefs.getPrefs().stay).toBe(false);
    vi.stubEnv("NEXT_PUBLIC_HOSTING", "");
    expect((await load()).prefs.getPrefs().stay).toBe(false);
  });

  it("works without any storage, as while prerendering", async () => {
    vi.resetModules();
    const prefs: PrefsModule = await import("./prefs");
    expect(prefs.getPrefs()).toEqual(DEFAULTS);
  });

  it("keeps every valid value", async () => {
    const chosen = {
      lang: "de",
      theme: "dark",
      accent: "mint",
      density: "compact",
      nav: "rail",
      keys: false,
      haptics: false,
      stay: true,
    };
    const { prefs } = await load({ stored: JSON.stringify(chosen) });
    expect(prefs.getPrefs()).toEqual(chosen);
  });

  it.each(["{", "5", "null", '"x"', "[]"])("survives %s", async (stored) => {
    const { prefs } = await load({ stored });
    expect(prefs.getPrefs()).toEqual(DEFAULTS);
  });

  it("replaces invalid values and drops unknown ones", async () => {
    const stored = JSON.stringify({
      lang: "fr",
      theme: "dark",
      accent: "sand",
      density: 1,
      nav: "wide",
      keys: "yes",
      other: 1,
    });
    const { prefs } = await load({ stored });
    expect(prefs.getPrefs()).toEqual({ ...DEFAULTS, theme: "dark" });
  });

  it("keeps an accent from before the new look, except for the one that is gone", async () => {
    const accentOf = async (accent: string) =>
      (await load({ stored: JSON.stringify({ accent }) })).prefs.getPrefs()
        .accent;
    expect(await accentOf("marigold")).toBe("marigold");
    expect(await accentOf("sky")).toBe("sky");
    expect(await accentOf("coral")).toBe("marigold");
  });

  it("returns the same object until something changes", async () => {
    const { prefs } = await load();
    const before = prefs.getPrefs();
    expect(prefs.getPrefs()).toBe(before);
    prefs.setPrefs({ keys: false });
    expect(prefs.getPrefs()).not.toBe(before);
  });
});

describe("changing", () => {
  it("stores, applies and tells the listeners", async () => {
    const { prefs, root, storage } = await load();
    const listener = vi.fn();
    const stop = prefs.subscribePrefs(listener);

    prefs.setPrefs({ theme: "dark", nav: "full" });

    expect(listener).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.get("fairbuddy.prefs")!)).toEqual({
      ...DEFAULTS,
      theme: "dark",
      nav: "full",
    });
    expect(root.dataset).toMatchObject({ theme: "dark", nav: "full" });

    stop();
    prefs.setPrefs({ nav: null });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(root.dataset).not.toHaveProperty("nav");
  });

  it("holds the choice in memory when storage is blocked", async () => {
    const { prefs, root } = await load({ blocked: true });
    prefs.setPrefs({ lang: "de" });
    expect(prefs.getPrefs().lang).toBe("de");
    expect(root.lang).toBe("de");
  });
});

it.each([
  ["system", false, "#ffffff"],
  ["system", true, "#0a0a0b"],
  ["light", true, "#ffffff"],
  ["dark", false, "#0a0a0b"],
])(
  "colours the bar of the phone for %s, dark system: %s",
  async (theme, dark, colour) => {
    const stored = JSON.stringify({ theme });
    const { prefs, bars } = await load({ stored, dark });
    prefs.applyPrefs();
    expect(bars).toEqual([{ content: colour }, { content: colour }]);
  },
);

describe("watching", () => {
  it("follows the system theme until stopped", async () => {
    const { prefs, root, scheme } = await load();
    const stop = prefs.watchPrefs();
    const [event, onChange] = scheme.addEventListener.mock.calls[0]!;
    expect(event).toBe("change");

    scheme.matches = true;
    onChange();
    expect(root.dataset.theme).toBe("dark");

    stop();
    expect(scheme.removeEventListener).toHaveBeenCalledWith("change", onChange);
  });

  it("takes over changes of other tabs", async () => {
    const { prefs, globals, storage, root } = await load();
    const listener = vi.fn();
    prefs.subscribePrefs(listener);
    const stop = prefs.watchPrefs();
    const [event, onStorage] = globals.addEventListener.mock.calls[0]!;
    expect(event).toBe("storage");
    storage.set("fairbuddy.prefs", '{"accent":"sky"}');

    onStorage({ key: "other" });
    expect(listener).not.toHaveBeenCalled();
    onStorage({ key: "fairbuddy.prefs" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(prefs.getPrefs().accent).toBe("sky");
    expect(root.dataset.accent).toBe("sky");

    stop();
    expect(globals.removeEventListener).toHaveBeenCalledWith(
      "storage",
      onStorage,
    );
  });
});

it.each([
  [null, true, "rail"],
  [null, false, "full"],
  ["rail", true, "full"],
  ["full", false, "rail"],
])(
  "switches the sidebar from %s on a wide window: %s",
  async (nav, wide, next) => {
    const { prefs, globals } = await load({ dark: wide });
    prefs.setPrefs({ nav: nav as "rail" | "full" | null });
    prefs.toggleNav();
    expect(prefs.getPrefs().nav).toBe(next);
    if (!nav) {
      expect(globals.matchMedia).toHaveBeenCalledWith("(min-width: 80rem)");
    }
  },
);

describe("vibrating", () => {
  async function phone(stored: string | null = null) {
    const { prefs } = await load({ stored });
    const vibrate = vi.fn();
    vi.stubGlobal("navigator", { vibrate });
    return { ...prefs, vibrate };
  }

  it("differs by kind", async () => {
    const { hasHaptics, haptic, vibrate } = await phone();
    expect(hasHaptics()).toBe(true);
    haptic("tap");
    haptic("saved");
    haptic("rejected");
    expect(vibrate.mock.calls).toEqual([[8], [[12, 40, 12]], [40]]);
  });

  it("can be switched off", async () => {
    const { haptic, vibrate } = await phone('{"haptics":false}');
    haptic("tap");
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("does nothing where it is not supported", async () => {
    const { prefs } = await load();
    expect(prefs.hasHaptics()).toBe(false);
    expect(() => prefs.haptic("tap")).not.toThrow();
  });
});

describe("the script in the head", () => {
  function boot(options?: Options) {
    const env = browser(options);
    runInNewContext(bootScript(), env.globals);
    return env;
  }

  const combinations = [null, "en", "de"].flatMap((lang) =>
    ["system", "light", "dark"].flatMap((theme) =>
      [true, false].flatMap((dark) =>
        [["fr", "de-AT", "en"], ["en-US"], ["fr-DE", "den"], []].map(
          (languages) => ({
            dark,
            languages,
            stored: JSON.stringify({
              lang,
              theme,
              accent: dark ? "rose" : undefined,
              density: dark ? "compact" : undefined,
              nav: dark ? "rail" : null,
            }),
          }),
        ),
      ),
    ),
  );

  it.each([
    ...combinations,
    { dark: true },
    { blocked: true },
    { stored: "{" },
  ])("agrees with applyPrefs for %j", async (options) => {
    const { root } = boot(options);
    const later = await load(options);
    later.prefs.applyPrefs();
    expect(root.lang).toMatch(/^(en|de)$/);
    expect({ ...root.dataset }).toEqual({ ...later.root.dataset });
    expect(root.lang).toBe(later.root.lang);
  });

  it("sets what was chosen", () => {
    const stored = '{"lang":"de","theme":"dark","nav":"rail"}';
    const { root } = boot({ stored, languages: ["en"] });
    expect(root.lang).toBe("de");
    expect({ ...root.dataset }).toEqual({
      theme: "dark",
      accent: "marigold",
      density: "comfortable",
      nav: "rail",
    });
  });

  it.each([
    ["a session", { "fairbuddy.session": "{}" }, "/FairBuddy/", true],
    ["a trial", { "fairbuddy.mode": "trial" }, "/FairBuddy/", true],
    ["another mode", { "fairbuddy.mode": "x" }, "/FairBuddy/", false],
    ["nothing", {}, "/FairBuddy/", false],
    [
      "another page",
      { "fairbuddy.session": "{}" },
      "/FairBuddy/privacy/",
      false,
    ],
  ])("on the landing page with %s", (_, items, path, leaves) => {
    const { replace } = boot({ items, path });
    if (leaves) expect(replace).toHaveBeenCalledWith("/FairBuddy/groups/");
    else expect(replace).not.toHaveBeenCalled();
  });

  it.each<[string, Options, number?]>([
    ["a trial", { items: { "fairbuddy.mode": "trial" } }, 1],
    [
      "a trial left behind by an account",
      { items: { "fairbuddy.mode": "trial", "fairbuddy.session": "{}" } },
    ],
    ["the demo", { search: "?g=1&demo=1" }, 1],
    ["the demo after a click", { tab: { "fairbuddy.demo": "1" } }, 1],
    ["a task", { search: "?g=1&demo=1&new=1" }, 2],
    ["another address", { search: "?q=mydemo=1" }],
    ["an account", { items: { "fairbuddy.session": "{}" } }],
  ])("keeps space for the line above the page in %s", (_, options, line) => {
    expect(boot(options).root.dataset.line).toBe(line);
  });

  it("stays small", () => {
    expect(bootScript().length).toBeLessThan(700);
  });
});
