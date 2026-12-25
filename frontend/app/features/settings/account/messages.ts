import { defineMessages } from "../../../lib/i18n/core";

export const messages = defineMessages(
  {
    emailTitle: "Change email",
    newEmail: "New email",
    emailBad: "Enter an email address, like ada@example.com.",
    sendCode: "Send code",
    codeSent: "We sent a code to {email}.",
    confirm: "Confirm",
    emailDone: "Your email is {email} now.",
    keepsOld: "Until you enter the code you sign in with your old address.",

    passwordTitle: "Change password",
    current: "Current password",
    currentMissing: "Enter your current password.",
    next: "New password",
    nextHint: "At least 12 characters. A few words in a row work well.",
    nextShort: "Use at least 12 characters.",
    setPassword: "Change password",
    passwordDone: "Your password is changed.",

    deleteTitle: "Delete your account?",
    deleteBody:
      "Your email, profile and payment details are erased. Your name stays in shared groups so others can finish.",
    deleteUnsettled:
      "Groups where nobody else has an account are deleted for good.",
    exportFirst: "Export first",
    deleteNow: "Delete account",
    deleteFailed: "That didn't work. Your account is still there.",
  },
  {
    emailTitle: "E-Mail ändern",
    newEmail: "Neue E-Mail",
    emailBad: "Gib eine E-Mail-Adresse ein, zum Beispiel ada@example.com.",
    sendCode: "Code senden",
    codeSent: "Wir haben einen Code an {email} geschickt.",
    confirm: "Bestätigen",
    emailDone: "Deine E-Mail ist jetzt {email}.",
    keepsOld:
      "Bis du den Code eingibst, meldest du dich mit der alten Adresse an.",

    passwordTitle: "Passwort ändern",
    current: "Aktuelles Passwort",
    currentMissing: "Gib dein aktuelles Passwort ein.",
    next: "Neues Passwort",
    nextHint: "Mindestens 12 Zeichen. Ein paar Wörter hintereinander sind gut.",
    nextShort: "Nimm mindestens 12 Zeichen.",
    setPassword: "Passwort ändern",
    passwordDone: "Dein Passwort ist geändert.",

    deleteTitle: "Dein Konto löschen?",
    deleteBody:
      "Deine E-Mail, dein Profil und deine Zahlungsdaten werden gelöscht. Dein Name bleibt in gemeinsamen Gruppen, damit die anderen fertig abrechnen können.",
    deleteUnsettled:
      "Gruppen, in denen sonst niemand ein Konto hat, werden endgültig gelöscht.",
    exportFirst: "Erst exportieren",
    deleteNow: "Konto löschen",
    deleteFailed: "Das hat nicht geklappt. Dein Konto ist noch da.",
  },
);
