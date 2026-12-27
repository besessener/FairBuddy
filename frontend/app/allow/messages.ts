import { defineMessages } from "../lib/i18n/core";

export const messages = defineMessages(
  {
    title: "Somebody asks for access",
    says: "The name is what they call themselves.",
    what: "If you allow it, they get an email with a password to start with and have an account like everybody else. If not, just close this page.",
    allow: "Allow",
    done: "Done, {name} is in",
    doneBody:
      "An email with a password to start with is on its way to {email}.",
    hasAccount: "{name} already has an account",
    hasAccountBody:
      "So no email was sent. They can sign in, or use “Forgot password?”.",
    full: "All places are taken",
    fullBody:
      "Raise the limit (fairbuddy:maxAccounts), or wait until somebody deletes their account. This link works until 30 days after they asked.",
    gone: "This link no longer works",
    goneBody:
      "It has been used already, or it is older than 30 days. Whoever is not in yet can ask again.",
    failed: "We couldn't load this request.",
    busy: "The email cannot be sent right now. Try again later, or tomorrow.",
    wrong: "That didn't work. Please try again.",
  },
  {
    title: "Jemand möchte Zugang",
    says: "Den Namen hat die Person selbst eingegeben.",
    what: "Wenn du zustimmst, kommt eine E-Mail mit einem Passwort für den Start, und es ist ein Konto wie jedes andere. Wenn nicht, schließ einfach diese Seite.",
    allow: "Erlauben",
    done: "Erledigt, {name} ist dabei",
    doneBody:
      "Eine E-Mail mit einem Passwort für den Start ist unterwegs an {email}.",
    hasAccount: "{name} hat schon ein Konto",
    hasAccountBody:
      "Deshalb ging keine E-Mail hinaus. Anmelden geht wie bisher, sonst hilft „Passwort vergessen?“.",
    full: "Alle Plätze sind vergeben",
    fullBody:
      "Erhöhe das Limit (fairbuddy:maxAccounts) oder warte, bis jemand sein Konto löscht. Dieser Link gilt bis 30 Tage nach der Anfrage.",
    gone: "Dieser Link gilt nicht mehr",
    goneBody:
      "Er wurde schon benutzt oder ist älter als 30 Tage. Wer noch nicht dabei ist, kann noch einmal anfragen.",
    failed: "Die Anfrage konnte nicht geladen werden.",
    busy: "Die E-Mail kann gerade nicht gesendet werden. Versuche es später oder morgen erneut.",
    wrong: "Das hat nicht geklappt. Bitte versuche es erneut.",
  },
);
