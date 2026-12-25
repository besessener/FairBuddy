"use client";

import { Dialog } from "../components/Dialog";
import { useLanguage, useT } from "../hooks/i18n";
import { usePrefs } from "../hooks/prefs";
import { defineMessages } from "../lib/i18n/core";
import { modKey } from "../lib/keys";
import { setPrefs } from "../lib/prefs";
import { CheckRow } from "../components/CheckRow";

const messages = defineMessages(
  {
    title: "Keyboard shortcuts",
    everywhere: "Everywhere",
    inGroup: "In a group",
    going: "Go to",
    editor: "While editing",
    or: "or",
    then: "then",
    palette: "Search and quick add",
    new: "New expense",
    sidebar: "Narrow or wide sidebar",
    help: "This list",
    undo: "Undo",
    close: "Close, one thing at a time",
    move: "Next and previous entry",
    open: "Open the entry",
    search: "Search and filter",
    settle: "Settle up",
    select: "Select the entry",
    range: "Select up to here",
    edit: "Edit",
    duplicate: "Duplicate",
    delete: "Delete, with Undo",
    home: "Groups",
    activity: "Activity",
    friends: "Friends",
    group: "Group 1 to 9 of the sidebar",
    save: "Save",
    saveNew: "Save and start the next one",
    single: "Shortcuts with a single key",
    singleHint: "Turn this off if you use speech input.",
  },
  {
    title: "Tastenkürzel",
    everywhere: "Überall",
    inGroup: "In einer Gruppe",
    going: "Gehe zu",
    editor: "Beim Bearbeiten",
    or: "oder",
    then: "dann",
    palette: "Suchen und schnell eintragen",
    new: "Neue Ausgabe",
    sidebar: "Schmale oder breite Seitenleiste",
    help: "Diese Liste",
    undo: "Rückgängig",
    close: "Schließen, eins nach dem anderen",
    move: "Nächster und voriger Eintrag",
    open: "Eintrag öffnen",
    search: "Suchen und filtern",
    settle: "Ausgleichen",
    select: "Eintrag auswählen",
    range: "Bis hierhin auswählen",
    edit: "Bearbeiten",
    duplicate: "Duplizieren",
    delete: "Löschen, mit Rückgängig",
    home: "Gruppen",
    activity: "Aktivitäten",
    friends: "Freunde",
    group: "Gruppe 1 bis 9 der Seitenleiste",
    save: "Speichern",
    saveNew: "Speichern und die nächste beginnen",
    single: "Kürzel mit nur einer Taste",
    singleHint: "Schalte das aus, wenn du mit Spracheingabe arbeitest.",
  },
);

type Key = keyof typeof messages.en;
/** `|` stands for "or", `>` for "then"; `mod` is Ctrl or Command. */
const LIST: { title: Key; rows: [keys: string, what: Key][] }[] = [
  {
    title: "everywhere",
    rows: [
      ["mod K", "palette"],
      ["N", "new"],
      ["mod Z", "undo"],
      ["Esc", "close"],
      ["B", "sidebar"],
      ["?", "help"],
    ],
  },
  {
    title: "inGroup",
    rows: [
      ["J | K", "move"],
      ["Enter", "open"],
      ["/", "search"],
      ["S", "settle"],
      ["X", "select"],
      ["Shift X", "range"],
      ["E", "edit"],
      ["D", "duplicate"],
      ["Delete", "delete"],
    ],
  },
  {
    title: "going",
    rows: [
      ["G > H", "home"],
      ["G > A", "activity"],
      ["G > F", "friends"],
      ["G > 1 | 9", "group"],
    ],
  },
  {
    title: "editor",
    rows: [
      ["mod Enter", "save"],
      ["mod Shift Enter", "saveNew"],
    ],
  },
];

function Keys({ keys }: { keys: string }) {
  const t = useT(messages);
  const mod = modKey(navigator.platform, useLanguage());
  return (
    <span className="flex flex-none items-center gap-1 text-small text-muted-foreground">
      {keys.split(" ").map((part, index) =>
        part === "|" || part === ">" ? (
          <span key={index}>
            {keys.includes("1 |") && part === "|"
              ? "–"
              : t(part === "|" ? "or" : "then")}
          </span>
        ) : (
          <kbd
            key={index}
            className="min-w-7 rounded-tag border border-control-border bg-background px-1.5 py-1 text-center text-label text-foreground normal-case"
          >
            {part === "mod" ? mod : part}
          </kbd>
        ),
      )}
    </span>
  );
}

export function Shortcuts({ onClose }: { onClose: () => void }) {
  const t = useT(messages);
  const { keys } = usePrefs();
  return (
    <Dialog title={t("title")} size="wide" onClose={onClose}>
      {/* Starts at the top of the list and not at the switch below it. */}
      <div
        data-focus-first
        tabIndex={-1}
        className="gap-10 outline-none md:columns-2"
      >
        {LIST.map(({ title, rows }) => (
          <section key={title} className="mb-5 break-inside-avoid">
            <h3 className="mb-1 text-label text-muted-foreground">
              {t(title)}
            </h3>
            <dl className="divide-y">
              {rows.map(([combination, what]) => (
                <div
                  key={what}
                  className="flex min-h-10 items-center justify-between gap-4 py-1"
                >
                  <dt className="text-[0.9375rem]">{t(what)}</dt>
                  <dd>
                    <Keys keys={combination} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="border-t pt-2">
        <CheckRow
          kind="switch"
          label={t("single")}
          hint={t("singleHint")}
          checked={keys}
          onChange={(value) => setPrefs({ keys: value })}
        />
      </div>
    </Dialog>
  );
}
