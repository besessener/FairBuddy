import { defineMessages } from "../../lib/i18n/core";

export const messages = defineMessages(
  {
    signOut: "Sign out?",
    signOutEverywhere: "Sign out everywhere?",
    signOutBody: "Your groups stay in your account.",
    signOutEverywhereBody:
      "Other devices follow within 30 minutes. Your groups stay in your account.",
    signOutUnsent: {
      one: "{count} change has not been sent yet and would be lost. Connect to the internet first to keep it.",
      other:
        "{count} changes have not been sent yet and would be lost. Connect to the internet first to keep them.",
    },
    signOutFailed: {
      one: "{count} change could not be saved and would be lost. You find it in its group.",
      other:
        "{count} changes could not be saved and would be lost. You find them in their groups.",
    },
    signOutNow: "Sign out",
  },
  {
    signOut: "Abmelden?",
    signOutEverywhere: "Überall abmelden?",
    signOutBody: "Deine Gruppen bleiben in deinem Konto.",
    signOutEverywhereBody:
      "Andere Geräte folgen innerhalb von 30 Minuten. Deine Gruppen bleiben in deinem Konto.",
    signOutUnsent: {
      one: "{count} Änderung ist noch nicht gesendet und ginge verloren. Geh erst online, um sie zu behalten.",
      other:
        "{count} Änderungen sind noch nicht gesendet und gingen verloren. Geh erst online, um sie zu behalten.",
    },
    signOutFailed: {
      one: "{count} Änderung konnte nicht gespeichert werden und ginge verloren. Du findest sie in ihrer Gruppe.",
      other:
        "{count} Änderungen konnten nicht gespeichert werden und gingen verloren. Du findest sie in ihren Gruppen.",
    },
    signOutNow: "Abmelden",
  },
);
