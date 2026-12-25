import type { Entry, Group } from "../../lib/client";
import { toCsv } from "../../lib/export/csv";
import type { Backup } from "../../lib/export/backup";
import type { Language } from "../../lib/i18n/core";
import { categories, kinds } from "../../lib/i18n/messages";
import { download, fileName } from "../../lib/share";
import { columns } from "./messages";

/** A table for a spreadsheet. Load this file with `import()`. */
export function saveCsv(
  group: Group,
  entries: Entry[],
  language: Language,
): void {
  const labels = {
    ...columns[language],
    ...kinds[language],
    ...categories[language],
  };
  download(
    new Blob([toCsv(group, entries, language, labels)], {
      type: "text/csv;charset=utf-8",
    }),
    fileName(group.name, "csv"),
  );
}

/** Everything of the groups in it, to be restored in the settings. */
export function saveBackup(backup: Backup, name: string): void {
  download(
    new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }),
    fileName(`${name} ${backup.exportedAt.slice(0, 10)}`, "json"),
  );
}
