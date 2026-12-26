import { defineMessages } from "../../../lib/i18n/core";

export const messages = defineMessages(
  {
    title: "Restore this backup?",
    from: "Saved on {date}. These groups are added as copies, next to the ones you have.",
    empty: "There are no groups in this backup.",
    entries: {
      one: "{count} entry",
      other: "{count} entries",
    },
    spots: "The other spots are open again: invite your friends anew.",
    restore: {
      one: "Restore {count} group",
      other: "Restore {count} groups",
    },
    progress: "Restoring",
    stay: "Please keep this page open.",
    failed: "It stopped halfway. Try again, it goes on where it stopped.",
    done: {
      one: "{count} group restored",
      other: "{count} groups restored",
    },
  },
  {
    title: "Diese Sicherung wiederherstellen?",
    from: "Gespeichert am {date}. Diese Gruppen kommen als Kopien dazu, neben denen, die du schon hast.",
    empty: "In dieser Sicherung sind keine Gruppen.",
    entries: {
      one: "{count} Eintrag",
      other: "{count} Einträge",
    },
    spots: "Alle anderen Plätze sind wieder frei: Lade deine Freunde neu ein.",
    restore: {
      one: "{count} Gruppe wiederherstellen",
      other: "{count} Gruppen wiederherstellen",
    },
    progress: "Wird wiederhergestellt",
    stay: "Bitte lass diese Seite offen.",
    failed:
      "Es ist mittendrin stehen geblieben. Versuch es noch einmal, dann geht es dort weiter.",
    done: {
      one: "{count} Gruppe wiederhergestellt",
      other: "{count} Gruppen wiederhergestellt",
    },
  },
);
