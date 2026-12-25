"use client";

import { useState } from "react";

import { useActions } from "../../hooks/data";
import { useLanguage, useT } from "../../hooks/i18n";
import type { Entry, Group } from "../../lib/client";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";

export function useExport(group: Group): {
  busy: "csv" | "backup" | null;
  saveTable: (entries: Entry[]) => Promise<void>;
  saveCopy: () => Promise<void>;
} {
  const t = useT(messages);
  const language = useLanguage();
  const { exportAll } = useActions();
  const [busy, setBusy] = useState<"csv" | "backup" | null>(null);

  const work = async (what: "csv" | "backup", save: () => Promise<void>) => {
    setBusy(what);
    try {
      await save();
    } catch {
      showToast({ text: t("exportFailed"), tone: "error" });
    }
    setBusy(null);
  };
  return {
    busy,
    saveTable: (entries) =>
      work("csv", async () => {
        const { saveCsv } = await import("../export/save");
        saveCsv(group, entries, language);
      }),
    saveCopy: () =>
      work("backup", async () => {
        const [{ saveBackup }, backup] = await Promise.all([
          import("../export/save"),
          exportAll([group.id]),
        ]);
        saveBackup(backup, group.name);
      }),
  };
}
