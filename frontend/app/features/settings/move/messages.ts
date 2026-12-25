import { defineMessages } from "../../../lib/i18n/core";

export const messages = defineMessages(
  {
    title: {
      one: "Move {count} group to your account?",
      other: "Move {count} groups to your account?",
    },
    body: "You made them on this device before you had an account. Moved, you find them on all your devices and can invite friends.",
    entries: "Everything in them comes along.",
    move: "Move",
    later: "Not now",
    progress: "Moving",
    stay: "Please keep this page open.",
    failed:
      "It stopped halfway. Nothing is lost: try again, and it goes on where it stopped.",
    done: {
      one: "{count} group is in your account now.",
      other: "{count} groups are in your account now.",
    },
    laterDone: "You find them in the settings when you change your mind.",
  },
  {
    title: {
      one: "{count} Gruppe in dein Konto übernehmen?",
      other: "{count} Gruppen in dein Konto übernehmen?",
    },
    body: "Du hast sie auf diesem Gerät angelegt, bevor du ein Konto hattest. Im Konto findest du sie auf allen Geräten und kannst Freunde einladen.",
    entries: "Alles darin kommt mit.",
    move: "Übernehmen",
    later: "Nicht jetzt",
    progress: "Wird übernommen",
    stay: "Bitte lass diese Seite offen.",
    failed:
      "Es ist mittendrin stehen geblieben. Nichts ist verloren: Versuch es noch einmal, dann geht es dort weiter.",
    done: {
      one: "{count} Gruppe ist jetzt in deinem Konto.",
      other: "{count} Gruppen sind jetzt in deinem Konto.",
    },
    laterDone:
      "In den Einstellungen findest du sie, wenn du es dir anders überlegst.",
  },
);
