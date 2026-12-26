import type { Color } from "./client";
import { type Language, resolveLanguage } from "./i18n/core";

export type Accent = Exclude<Color, "coral" | "sand">;

export interface Prefs {
  /** Null: the language of the browser. */
  lang: Language | null;
  theme: "system" | "light" | "dark";
  accent: Accent;
  density: "comfortable" | "compact";
  /** Null: the width of the window decides. */
  nav: "rail" | "full" | null;
  /** Shortcuts that are a single key. */
  keys: boolean;
  haptics: boolean;
  /** The last choice of "Stay signed in". */
  stay: boolean;
}

const PREFS_KEY = "fairbuddy.prefs";

export const ACCENTS = [
  "marigold",
  "lime",
  "rose",
  "mint",
  "sky",
  "lilac",
] as const satisfies readonly Accent[];

const DEFAULTS: Prefs = {
  lang: null,
  theme: "system",
  accent: "marigold",
  density: "comfortable",
  nav: null,
  keys: true,
  haptics: true,
  // Only an address that no other site shares is a safe place for the sign-in, so elsewhere people choose it.
  stay: process.env.NEXT_PUBLIC_HOSTING === "aws",
};

const ALLOWED: { [K in keyof Prefs]: readonly Prefs[K][] } = {
  lang: [null, "en", "de"],
  theme: ["system", "light", "dark"],
  accent: ACCENTS,
  density: ["comfortable", "compact"],
  nav: [null, "rail", "full"],
  keys: [true, false],
  haptics: [true, false],
  stay: [true, false],
};

const listeners = new Set<() => void>();
let prefs: Prefs | null = null;

/** Keeps what is valid and takes the default for the rest. */
function read(): Prefs {
  let stored: Record<string, unknown> = {};
  try {
    stored = JSON.parse(localStorage.getItem(PREFS_KEY)!) ?? {};
  } catch {
    // Storage is blocked, absent during prerendering, or holds something else.
  }
  const entries = Object.entries(ALLOWED).map(([key, allowed]) => [
    key,
    (allowed as readonly unknown[]).includes(stored[key])
      ? stored[key]
      : DEFAULTS[key as keyof Prefs],
  ]);
  return Object.fromEntries(entries) as Prefs;
}

/** The same object until something changes. */
export function getPrefs(): Prefs {
  prefs ??= read();
  return prefs;
}

/** What the prerendered HTML was made with. */
export function getServerPrefs(): Prefs {
  return DEFAULTS;
}

function changed(next: Prefs): void {
  prefs = next;
  applyPrefs();
  listeners.forEach((listener) => listener());
}

export function setPrefs(change: Partial<Prefs>): void {
  const next = { ...getPrefs(), ...change };
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Storage is blocked: the choice lasts until the page is closed.
  }
  changed(next);
}

/** Between the narrow and the full sidebar; until chosen, the width of the window decides. */
export function toggleNav(): void {
  const { nav } = getPrefs();
  const full = nav ? nav === "full" : matchMedia("(min-width: 80rem)").matches;
  setPrefs({ nav: full ? "rail" : "full" });
}

export function subscribePrefs(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function currentLanguage(): Language {
  return resolveLanguage(getPrefs().lang, navigator.languages);
}

/** The same result as the script in `boot.ts`, which runs before the first paint. */
export function applyPrefs(): void {
  const { theme, accent, density, nav } = getPrefs();
  const root = document.documentElement;
  const isDark =
    theme === "system"
      ? matchMedia("(prefers-color-scheme: dark)").matches
      : theme === "dark";

  root.lang = currentLanguage();
  root.dataset.theme = isDark ? "dark" : "light";
  // The bar of the phone above the page. The tags follow only the system.
  for (const tag of document.querySelectorAll<HTMLMetaElement>(
    "meta[name=theme-color]",
  )) {
    tag.content = isDark ? "#0a0a0b" : "#ffffff";
  }
  root.dataset.accent = accent;
  root.dataset.density = density;
  if (nav) root.dataset.nav = nav;
  else delete root.dataset.nav;
}

/** Follows the system theme and changes made in other tabs. */
export function watchPrefs(): () => void {
  const scheme = matchMedia("(prefers-color-scheme: dark)");
  const onStorage = (event: StorageEvent) => {
    if (event.key === PREFS_KEY) changed(read());
  };
  scheme.addEventListener("change", applyPrefs);
  addEventListener("storage", onStorage);
  return () => {
    scheme.removeEventListener("change", applyPrefs);
    removeEventListener("storage", onStorage);
  };
}

const VIBRATIONS = { tap: 8, saved: [12, 40, 12], rejected: 40 };

export function hasHaptics(): boolean {
  return "vibrate" in navigator;
}

/** Never the only feedback: many devices cannot do it. */
export function haptic(kind: keyof typeof VIBRATIONS): void {
  if (hasHaptics() && getPrefs().haptics) navigator.vibrate(VIBRATIONS[kind]);
}
