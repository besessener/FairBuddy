import { defineMessages } from "../i18n/core";
import type { AuthErrorCode } from "./errors";

/** One text for every `AuthErrorCode`. */
export const authErrors = defineMessages(
  {
    credentials: "Email or password is not right.",
    locked: "Too many tries. Wait a few minutes, then try again.",
    currentPassword: "Your current password is not right.",
    sessionEnded: "You have been signed out. Please sign in again.",
    unconfirmed: "This address is not confirmed yet.",
    emailTaken: "This email already has an account.",
    codeWrong: "That code is not right. Check the latest email.",
    codeExpired: "That code has expired. We can send a new one.",
    passwordWeak: "Use at least 12 characters.",
    tooMany: "Too many tries. Please wait a little.",
    mailFailed:
      "We cannot send the email right now. Try again tomorrow, or try FairBuddy without an account.",
    offline: "No connection. Nothing was lost.",
    unknown: "Something went wrong. Please try again.",
  } satisfies Record<AuthErrorCode, string>,
  {
    credentials: "E-Mail oder Passwort stimmt nicht.",
    locked:
      "Zu viele Versuche. Warte ein paar Minuten und versuche es dann erneut.",
    currentPassword: "Dein aktuelles Passwort stimmt nicht.",
    sessionEnded: "Du wurdest abgemeldet. Bitte melde dich erneut an.",
    unconfirmed: "Diese Adresse ist noch nicht bestätigt.",
    emailTaken: "Zu dieser E-Mail gibt es schon ein Konto.",
    codeWrong: "Der Code stimmt nicht. Schau in die neueste E-Mail.",
    codeExpired: "Der Code ist abgelaufen. Wir können einen neuen senden.",
    passwordWeak: "Nimm mindestens 12 Zeichen.",
    tooMany: "Zu viele Versuche. Bitte warte etwas.",
    mailFailed:
      "Die E-Mail kann gerade nicht gesendet werden. Versuche es morgen erneut oder probiere FairBuddy ohne Konto aus.",
    offline: "Keine Verbindung. Es ging nichts verloren.",
    unknown: "Etwas ist schiefgelaufen. Bitte versuche es erneut.",
  },
);
