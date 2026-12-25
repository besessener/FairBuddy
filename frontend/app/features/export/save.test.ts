import { beforeEach, expect, it, vi } from "vitest";

import type { Entry, Group } from "../../lib/client";
import type { Backup } from "../../lib/export/backup";
import * as share from "../../lib/share";
import { saveBackup, saveCsv } from "./save";

vi.mock(import("../../lib/share"), async (original) => ({
  ...(await original()),
  download: vi.fn(),
}));
const download = vi.mocked(share.download);
beforeEach(() => download.mockReset());
const saved = async () => {
  const [blob, name] = download.mock.calls[0]!;
  return { name, type: blob.type, text: await blob.text() };
};

const group = {
  name: "Oslo",
  currency: "EUR",
  members: [{ id: "a", name: "Ada" }],
} as Group;
const entry = {
  kind: "expense",
  title: "Hut",
  category: "lodging",
  note: "",
  date: "2026-06-10",
  amount: 500,
  currency: "EUR",
  rate: null,
  baseAmount: 500,
  baseCurrency: "EUR",
  payers: { a: 500 },
  paid: { a: 500 },
  shares: { a: 500 },
  split: { mode: "equal", members: ["a"] },
} as unknown as Entry;

it("saves a table with the words of the language", async () => {
  saveCsv(group, [entry], "de");
  const { name, type, text } = await saved();
  expect(name).toBe("Oslo.csv");
  expect(type).toBe("text/csv;charset=utf-8");
  expect(text).toContain("Hut");
  expect(text).toContain("Unterkunft");
  expect(text).toContain("Ausgabe");
  expect(text).toContain("Datum");
});

it("saves a backup with its day in the name", async () => {
  const backup = { exportedAt: "2026-06-10T12:00:00Z" } as Backup;
  saveBackup(backup, "Oslo");
  const { name, type, text } = await saved();
  expect(name).toBe("Oslo 2026-06-10.json");
  expect(type).toBe("application/json");
  expect(JSON.parse(text)).toEqual(backup);
  expect(text).toContain("\n  ");
});
