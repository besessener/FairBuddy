import { describe, expect, it } from "vitest";

import type { Group } from "../../lib/client";
import { reminderText, summaryText } from "./reminder";

const group = {
  name: "Oslo",
  currency: "EUR",
  me: "a",
  members: [
    { id: "a", name: "Ada" },
    { id: "b", name: "Ben" },
  ],
} as Group;
const money = (amount: number, currency: string) => `${amount} ${currency}`;
const text = (more: Partial<Parameters<typeof reminderText>[0]> = {}) =>
  reminderText({
    group,
    member: { name: "Ben" },
    amount: 1250,
    tone: "friendly",
    language: "en",
    money,
    paypal: null,
    bank: null,
    ...more,
  });

describe("reminderText", () => {
  it("says who, what for and how much", () => {
    expect(text()).toBe(
      "Hi Ben, for Oslo it's 1250 EUR from you to me.\nThanks, Ada",
    );
    expect(text({ language: "de" })).toBe(
      "Hallo Ben, für Oslo sind es 1250 EUR von dir an mich.\nDanke, Ada",
    );
  });
  it("adds the ways to pay, each on its own line", () => {
    const bank = { name: "Ada Example", iban: "DE89370400440532013000" };
    expect(text({ paypal: "AdaExample", bank })).toBe(
      [
        "Hi Ben, for Oslo it's 1250 EUR from you to me.",
        "You can pay here: https://paypal.me/AdaExample/12.50EUR",
        "IBAN: DE89 3704 0044 0532 0130 00 (Ada Example)",
        "Thanks, Ada",
      ].join("\n"),
    );
  });
  it("is short in the other tones", () => {
    expect(text({ tone: "short", paypal: "AdaExample" })).toBe(
      "Oslo: 1250 EUR from you to me.\nhttps://paypal.me/AdaExample/12.50EUR",
    );
    expect(text({ tone: "funny" })).toBe(
      "Hi Ben, my wallet misses 1250 EUR from Oslo. Bring them home?",
    );
  });
  it("leaves out the name of somebody who is gone", () => {
    expect(text({ group: { ...group, me: "x" } })).toMatch(/Thanks, $/);
  });
});

describe("summaryText", () => {
  it("lists the payments that are left", () => {
    const transfers = [
      { from: "a", to: "b", amount: 100 },
      { from: "b", to: "a", amount: 5 },
    ];
    expect(summaryText(group, transfers, "en", money)).toBe(
      "Open payments in Oslo:\n• Ada pays Ben 100 EUR\n• Ben pays Ada 5 EUR",
    );
  });
  it("says when nothing is left", () => {
    expect(summaryText(group, [], "de", money)).toBe(
      "Oslo: alles ausgeglichen. Niemand schuldet etwas.",
    );
  });
});
