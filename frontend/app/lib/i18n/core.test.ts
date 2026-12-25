import { describe, expect, it, vi } from "vitest";

import {
  cached,
  defineMessages,
  resolveLanguage,
  resolveLocale,
  translator,
} from "./core";

const catalogue = defineMessages(
  {
    save: "Save",
    owes: "{name} owes {amount}, says {name}",
    people: { one: "{count} person", other: "{count} people" },
  },
  {
    save: "Speichern",
    owes: "{name} schuldet {amount}, sagt {name}",
    people: { one: "{count} Person", other: "{count} Personen" },
  },
);

describe("translator", () => {
  it("returns the text of the language", () => {
    expect(translator(catalogue, "en")("save")).toBe("Save");
    expect(translator(catalogue, "de")("save")).toBe("Speichern");
  });

  it("fills every placeholder", () => {
    expect(
      translator(catalogue, "de")("owes", { name: "Mia", amount: "4 €" }),
    ).toBe("Mia schuldet 4 €, sagt Mia");
  });

  it("chooses the plural form and formats the number", () => {
    const t = translator(catalogue, "en");
    expect(t("people", { count: 1 })).toBe("1 person");
    expect(t("people", { count: 0 })).toBe("0 people");
    expect(t("people", { count: 1234 })).toBe("1,234 people");
    expect(translator(catalogue, "de")("people", { count: 1234 })).toBe(
      "1.234 Personen",
    );
  });

  it("does not read a value as a placeholder", () => {
    expect(
      translator(catalogue, "en")("owes", { name: "{amount}", amount: "$&" }),
    ).toBe("{amount} owes $&, says {amount}");
  });
});

describe("cached", () => {
  it("makes each value once, also when it is nothing", () => {
    const make = vi.fn((key: string) => (key === "none" ? undefined : [key]));
    const get = cached(make);
    expect(make).not.toHaveBeenCalled();
    expect(get("a")).toBe(get("a"));
    expect(get("b")).toEqual(["b"]);
    expect([get("none"), get("none")]).toEqual([undefined, undefined]);
    expect(make.mock.calls).toEqual([["a"], ["b"], ["none"]]);
  });
});

describe("resolveLanguage", () => {
  it("prefers the chosen language", () => {
    expect(resolveLanguage("en", ["de-DE"])).toBe("en");
  });

  it("takes the first language of the browser it knows", () => {
    expect(resolveLanguage(null, ["fr-FR", "DE-at", "en"])).toBe("de");
    expect(resolveLanguage(null, ["en-GB", "de"])).toBe("en");
    expect(resolveLanguage(null, ["fr-DE", "den", "en"])).toBe("en");
  });

  it("falls back to English", () => {
    expect(resolveLanguage(null, ["fr"])).toBe("en");
    expect(resolveLanguage(null, [])).toBe("en");
  });
});

describe("resolveLocale", () => {
  it("takes the first locale of the language", () => {
    expect(resolveLocale("de", ["en-US", "de-CH", "de"])).toBe("de-CH");
    expect(resolveLocale("en", ["EN-gb"])).toBe("EN-gb");
    expect(resolveLocale("de", ["de"])).toBe("de");
  });

  it("does not take another language with the same beginning", () => {
    expect(resolveLocale("de", ["den-CA", "x-de"])).toBe("de");
  });

  it("falls back to the language", () => {
    expect(resolveLocale("de", ["en-US"])).toBe("de");
  });
});
