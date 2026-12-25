import type { FieldCode } from "../client";
import { LIMITS } from "./limits";

export type TextFieldName =
  "groupName" | "name" | "title" | "itemName" | "note" | "emoji";

const RANGES: Record<TextFieldName, readonly [min: number, max: number]> = {
  groupName: [1, LIMITS.groupName],
  name: [1, LIMITS.name],
  title: [0, LIMITS.title],
  itemName: [0, LIMITS.itemName],
  note: [0, LIMITS.note],
  emoji: [1, 16], // never more than the 64 bytes the server allows
};

// Control characters, line separators and marks that reverse the direction of what follows.
const REFUSED =
  // eslint-disable-next-line no-control-regex -- They are what it looks for.
  /[\u0000-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/;

// An empty Braille cell counts as a symbol and a Hangul filler as a letter, but they show nothing.
const VISIBLE =
  /(?![\p{Default_Ignorable_Code_Point}\u2800])[\p{L}\p{N}\p{S}\p{P}]/u;
// Joiners, direction marks and the like.
const INVISIBLE = /[\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** Whether a text is free of characters that nobody can see and that can mislead. */
export function isPlain(text: string): boolean {
  return !REFUSED.test(text) && text.isWellFormed();
}

export function checkText(
  field: TextFieldName,
  text: string,
): { value: string } | { error: FieldCode } {
  const value = text.normalize("NFC").trim();
  if (!isPlain(field === "note" ? value.replaceAll("\n", " ") : value))
    return { error: "characters" };
  const isName = field === "name" || field === "groupName";
  if (isName && !VISIBLE.test(value)) return { error: "required" };
  const [min, max] = RANGES[field];
  const length = Array.from(value).length;
  if (length < min) return { error: "required" };
  if (length > max) return { error: "length" };
  return { value };
}

/** To see whether two names look the same to people. */
export function foldName(name: string): string {
  return name.normalize("NFKC").replace(INVISIBLE, "").trim().toLowerCase();
}
