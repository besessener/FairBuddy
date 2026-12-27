import { defineMessages } from "../i18n/core";
import type { AuthErrorCode } from "./errors";

/** One text for every `AuthErrorCode` that is an error for the person. */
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
    noPasskey: "No passkey for this address on this device. Use your password.",
    passkeyRefused:
      "That didn't work with the passkey. Try again or use your password.",
    passkeyExists: "This device already has a passkey for your account.",
    passkeyLimit: "You have 20 passkeys, the most there can be.",
    passkeyExpired: "That took too long. Please try again.",
    passkeyUnsupported: "This device cannot make a passkey for FairBuddy.",
    passkeyOff: "Passkeys do not work here at the moment. Use your password.",
    newPassword: "Choose a password of your own first.",
    startPassword:
      "Sign in with the start password from our email. If you no longer have it, or it is older than 30 days, ask for access again, or ask whoever let you in.",
    inviteNeeded:
      "That needs an invite that still works. Without one, ask for access here.",
    accountsFull: "All places are taken.",
    passwordNeeded:
      "You signed in a while ago. Enter your password before you add a passkey.",
    offline: "No connection. Nothing was lost.",
    unknown: "Something went wrong. Please try again.",
  } satisfies Record<Exclude<AuthErrorCode, "cancelled">, string>,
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
    noPasskey:
      "Kein Passkey für diese Adresse auf diesem Gerät. Nimm dein Passwort.",
    passkeyRefused:
      "Mit dem Passkey hat es nicht geklappt. Versuche es erneut oder nimm dein Passwort.",
    passkeyExists: "Dieses Gerät hat schon einen Passkey für dein Konto.",
    passkeyLimit: "Du hast 20 Passkeys, mehr sind nicht möglich.",
    passkeyExpired: "Das hat zu lange gedauert. Bitte versuche es erneut.",
    passkeyUnsupported:
      "Dieses Gerät kann keinen Passkey für FairBuddy erstellen.",
    passkeyOff: "Passkeys gehen hier gerade nicht. Nimm dein Passwort.",
    newPassword: "Wähl zuerst ein eigenes Passwort.",
    startPassword:
      "Melde dich mit dem Startpasswort aus unserer E-Mail an. Hast du es nicht mehr oder ist es älter als 30 Tage, frag noch einmal an oder melde dich bei der Person, die dich hereingelassen hat.",
    inviteNeeded:
      "Dafür brauchst du eine Einladung, die noch gilt. Ohne kannst du hier anfragen.",
    accountsFull: "Alle Plätze sind vergeben.",
    passwordNeeded:
      "Du hast dich vor einer Weile angemeldet. Gib dein Passwort ein, bevor du einen Passkey hinzufügst.",
    offline: "Keine Verbindung. Es ging nichts verloren.",
    unknown: "Etwas ist schiefgelaufen. Bitte versuche es erneut.",
  },
);
