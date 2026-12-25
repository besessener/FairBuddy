import { expect, it } from "vitest";

import { checkText } from "../../lib/domain/text";
import { DEFAULT_EMOJI, EMOJI, emojiFor, lastEmoji } from "./look";

it("offers 24 different pictures the server accepts", () => {
  expect(new Set(EMOJI).size).toBe(24);
  expect(EMOJI).toContain(DEFAULT_EMOJI);
  for (const emoji of EMOJI) {
    expect(checkText("emoji", emoji)).toEqual({ value: emoji });
    expect(lastEmoji(emoji)).toBe(emoji);
  }
});

it.each([
  ["🦊", "🦊"],
  ["🦊🐻", "🐻"],
  ["a 🇵🇹 b", "🇵🇹"],
  ["3️⃣", "3️⃣"],
  ["abc 1", null],
  ["", null],
])("takes the last emoji of %j", (text, emoji) => {
  expect(lastEmoji(text)).toBe(emoji);
});

it.each([
  ["Skifahren 2027", "🎿"],
  ["Urlaub mit Mia", "🏖️"],
  ["Weekend skiing", "🎿"],
  ["Beach house", "🏖️"],
  ["WG Süd", "🏠"],
  ["Mias Geburtstag", "🎂"],
  ["Bar night", "🍻"],
  ["Barcelona", DEFAULT_EMOJI],
  ["Wgs", DEFAULT_EMOJI],
  ["Skiurlaub", "🎿"],
  ["Fußball-Team", "⚽"],
  ["Lisbon", DEFAULT_EMOJI],
  ["", DEFAULT_EMOJI],
])("finds a picture for %j", (name, emoji) => {
  expect(emojiFor(name)).toBe(emoji);
});

it("suggests only pictures that can be chosen", () => {
  expect(EMOJI).toContain(emojiFor("Pizza"));
});
