import type { Language } from "./i18n/core";

type Pressed = Pick<
  KeyboardEvent,
  | "key"
  | "ctrlKey"
  | "metaKey"
  | "altKey"
  | "shiftKey"
  | "repeat"
  | "isComposing"
>;

/** Moving through a list is the only thing that makes sense while a key is held. */
const REPEATABLE = ["j", "k", "arrowup", "arrowdown"];

/**
 * The name of a shortcut, such as `n`, `shift+x`, `mod+k`, `mod+shift+enter`, `?` or `escape`.
 * `mod` is Ctrl or Command. Signs carry no `shift`, because keyboards differ in where they are.
 * Null: composing text, held down, or a combination that belongs to the system.
 */
export function shortcutOf(event: Pressed): string | null {
  const key = event.key.toLowerCase();
  if (event.isComposing || event.altKey) return null;
  if (event.repeat && !REPEATABLE.includes(key)) return null;

  const named = /^\p{L}$/u.test(key) || key.length > 1;
  return [
    (event.ctrlKey || event.metaKey) && "mod",
    event.shiftKey && named && "shift",
    key,
  ]
    .filter(Boolean)
    .join("+");
}

/** Shortcuts stay out of the way while somebody types. */
export function inField(target: EventTarget | null): boolean {
  return Boolean(
    (target as Element | null)?.closest?.(
      "input:not([type=checkbox], [type=radio]), textarea, select, [contenteditable]",
    ),
  );
}

/** How the keyboard names the key that `mod` stands for. */
export function modKey(
  platform: string,
  language: Language,
): "\u2318" | "Ctrl" | "Strg" {
  if (/mac|iphone|ipad/i.test(platform)) return "\u2318";
  return language === "de" ? "Strg" : "Ctrl";
}
