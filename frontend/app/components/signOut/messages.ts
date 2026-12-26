import { defineMessages } from "../../lib/i18n/core";

export const messages = defineMessages(
  {
    signOut: "Sign out?",
    signOutEverywhere: "Sign out everywhere?",
    signOutBody: "Your groups stay in your account.",
    signOutEverywhereBody:
      "Other devices follow within 30 minutes. Your groups stay in your account.",
    passkeysStay: {
      one: "You have {count} passkey. It can still sign in. If you don't know it, remove it first.",
      other:
        "You have {count} passkeys. They can still sign in. Remove those you don't know first.",
    },
    passkeysMayStay:
      "If you have passkeys, they can still sign in. Remove those you don't know first.",
    showPasskeys: "Show passkeys",
    signOutUnsent: {
      one: "{count} change has not been sent yet and would be lost. Connect to the internet first to keep it.",
      other:
        "{count} changes have not been sent yet and would be lost. Connect to the internet first to keep them.",
    },
    signOutFailed: {
      one: "{count} change could not be saved and would be lost. You find it in its group or on the page with your groups.",
      other:
        "{count} changes could not be saved and would be lost. You find them in their groups or on the page with your groups.",
    },
    signOutNow: "Sign out",
  },
  {
    signOut: "Abmelden?",
    signOutEverywhere: "Überall abmelden?",
    signOutBody: "Deine Gruppen bleiben in deinem Konto.",
    signOutEverywhereBody:
      "Andere Geräte folgen innerhalb von 30 Minuten. Deine Gruppen bleiben in deinem Konto.",
    passkeysStay: {
      one: "Du hast {count} Passkey. Damit kann man sich weiter anmelden. Wenn du ihn nicht kennst, entferne ihn zuerst.",
      other:
        "Du hast {count} Passkeys. Damit kann man sich weiter anmelden. Entferne zuerst alle, die du nicht kennst.",
    },
    passkeysMayStay:
      "Falls du Passkeys hast, kann man sich damit weiter anmelden. Entferne zuerst alle, die du nicht kennst.",
    showPasskeys: "Passkeys ansehen",
    signOutUnsent: {
      one: "{count} Änderung ist noch nicht gesendet und ginge verloren. Geh erst online, um sie zu behalten.",
      other:
        "{count} Änderungen sind noch nicht gesendet und gingen verloren. Geh erst online, um sie zu behalten.",
    },
    signOutFailed: {
      one: "{count} Änderung konnte nicht gespeichert werden und ginge verloren. Du findest sie in ihrer Gruppe oder auf der Seite mit deinen Gruppen.",
      other:
        "{count} Änderungen konnten nicht gespeichert werden und gingen verloren. Du findest sie in ihren Gruppen oder auf der Seite mit deinen Gruppen.",
    },
    signOutNow: "Abmelden",
  },
);
