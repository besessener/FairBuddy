/** What a shortcut can ask for. Whoever is on the screen provides it, see `commands.ts`. */
export type Command =
  | "palette"
  | "help"
  | "new"
  | "settle"
  | "search"
  | "next"
  | "previous"
  | "select"
  | "range"
  | "edit"
  | "duplicate"
  | "delete"
  | "sidebar"
  | "save"
  | "saveNew"
  | "close"
  | "invite"
  | "export"
  | "print"
  | "home"
  | "activity"
  | "friends"
  | `group${number}`;

/** Work while somebody types, and stay when single keys are switched off. */
const ALWAYS: Record<string, Command> = {
  "mod+k": "palette",
  "mod+enter": "save",
  "mod+shift+enter": "saveNew",
  escape: "close",
};
/** These have modifiers or no letter, so switching off single keys leaves them alone. */
const NAMED: Record<string, Command> = {
  delete: "delete",
  backspace: "delete",
};
const SINGLE: Record<string, Command> = {
  n: "new",
  s: "settle",
  "/": "search",
  j: "next",
  k: "previous",
  x: "select",
  "shift+x": "range",
  e: "edit",
  d: "duplicate",
  b: "sidebar",
  "?": "help",
};
const IN_LEDGER: Record<string, Command> = {
  arrowdown: "next",
  arrowup: "previous",
};
const AFTER_G: Record<string, Command> = {
  h: "home",
  a: "activity",
  f: "friends",
};
const PATIENCE = 1500;

export interface KeyPlace {
  /** The focus is where text is typed. */
  field: boolean;
  /** The focus is on a row or a control of the ledger. */
  ledger: boolean;
  /** Single keys are switched on in the settings. */
  keys: boolean;
  /** Milliseconds, for `G` and the key after it. */
  at: number;
}

/** Reads names from `shortcutOf`. Remembers a `G` for a moment. */
export function createKeymap(): (
  name: string,
  place: KeyPlace,
) => Command | null {
  let waiting = -Infinity;
  return (name, { field, ledger, keys, at }) => {
    const afterG = at - waiting <= PATIENCE;
    waiting = -Infinity;
    if (ALWAYS[name]) return ALWAYS[name];
    if (field) return null;
    if (NAMED[name]) return NAMED[name];
    if (ledger && IN_LEDGER[name]) return IN_LEDGER[name];
    if (!keys) return null;
    if (afterG) {
      if (AFTER_G[name]) return AFTER_G[name];
      if (/^[1-9]$/.test(name)) return `group${Number(name)}`;
    }
    if (name === "g") waiting = at;
    return SINGLE[name] ?? null;
  };
}
