import { expect, it } from "vitest";

import type { Catalogue } from "./core";

type Text = string | { one: string; other: string };

const modules = import.meta.glob<Record<string, unknown>>(
  ["../../**/messages.ts", "./errors.ts"],
  { eager: true },
);

const catalogues = Object.entries(modules).flatMap(([file, exports]) =>
  Object.entries(exports)
    .filter(([, value]) => isCatalogue(value))
    .map(([name, value]) => ({
      name: `${file} ${name}`,
      catalogue: value as Catalogue<Record<string, Text>>,
    })),
);

function isCatalogue(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "en" in value &&
    "de" in value
  );
}

const forms = (text: Text) =>
  typeof text === "string" ? [text] : [text.one, text.other];

const placeholders = (text: Text) =>
  [
    ...new Set(
      forms(text).flatMap((form) =>
        [...form.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!),
      ),
    ),
  ].sort();

it("finds the catalogues", () => {
  expect(catalogues.map(({ name }) => name)).toContain("./messages.ts common");
  expect(catalogues.map(({ name }) => name)).toContain("./errors.ts errors");
});

it.each(catalogues)(
  "$name says the same in both languages",
  ({ catalogue }) => {
    expect(Object.keys(catalogue.de).sort()).toEqual(
      Object.keys(catalogue.en).sort(),
    );
    for (const [key, english] of Object.entries(catalogue.en)) {
      const german = catalogue.de[key] as Text;
      expect(placeholders(german), key).toEqual(placeholders(english));
      for (const text of [...forms(english), ...forms(german)]) {
        expect(text.trim(), key).toBe(text);
        expect(text, key).not.toBe("");
      }
    }
  },
);
