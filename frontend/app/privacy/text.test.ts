import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

async function load(hosting = "") {
  vi.stubEnv("NEXT_PUBLIC_HOSTING", hosting);
  vi.resetModules();
  return import("./text");
}
type Text = Awaited<ReturnType<typeof load>>;

afterEach(() => vi.unstubAllEnvs());

describe("the text", () => {
  let text: Text;
  beforeEach(async () => {
    text = await load();
  });

  it("says the same in both languages", () => {
    const { en, de } = text.SECTIONS;
    expect(en.length).toBeGreaterThan(3);
    expect(de.map(({ text }) => text.length)).toEqual(
      en.map(({ text }) => text.length),
    );
  });

  it.each(["en", "de"] as const)("leaves nothing empty in %s", (language) => {
    const { CONTACT, SECTIONS, TITLE } = text;
    const words = [
      TITLE[language],
      ...Object.values(CONTACT[language]),
      ...SECTIONS[language].flatMap(({ title, text }) => [title, ...text]),
    ];
    expect(SECTIONS[language].every(({ text }) => text.length > 0)).toBe(true);
    expect(words).toEqual(words.filter((word) => word.trim() !== ""));
  });
});

describe("who sees the IP address", () => {
  const services = ({ SECTIONS }: Text, language: "en" | "de") =>
    SECTIONS[language].flatMap(({ text }) => text).join(" ");

  it.each(["en", "de"] as const)(
    "is whoever delivers the site, in %s",
    async (language) => {
      const pages = services(await load(), language);
      expect(pages).toMatch(/GitHub Pages.*GitHub.*IP/);
      expect(pages).not.toContain("CloudFront");
      const amazon = services(await load("aws"), language);
      expect(amazon).toMatch(/Amazon CloudFront.*Amazon.*IP/);
      expect(amazon).not.toContain("GitHub");
    },
  );
});
