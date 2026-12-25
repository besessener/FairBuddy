import { expect, it } from "vitest";

import { CONTACT, SECTIONS, TITLE } from "./text";

it("says the same in both languages", () => {
  const { en, de } = SECTIONS;
  expect(en.length).toBeGreaterThan(3);
  expect(de.map(({ text }) => text.length)).toEqual(
    en.map(({ text }) => text.length),
  );
});

it.each(["en", "de"] as const)("leaves nothing empty in %s", (language) => {
  const words = [
    TITLE[language],
    ...Object.values(CONTACT[language]),
    ...SECTIONS[language].flatMap(({ title, text }) => [title, ...text]),
  ];
  expect(SECTIONS[language].every(({ text }) => text.length > 0)).toBe(true);
  expect(words).toEqual(words.filter((word) => word.trim() !== ""));
});
