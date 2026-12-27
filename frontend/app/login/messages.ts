import { defineMessages } from "../lib/i18n/core";

export const messages = defineMessages(
  {
    signin: "Sign in",
    signup: "Create account",
    forgot: "Forgot password?",
    confirm: "Enter the code",
    reset: "Set a new password",
    ask: "Ask for access",
    asked: "We got your request",
    full: "All places are taken",
    choose: "Choose your password",

    email: "Email",
    password: "Password",
    newPassword: "New password",
    emailBad: "Enter an email address, like ada@example.com.",
    passwordMissing: "Enter your password.",
    passwordHint: "At least 12 characters. A few words in a row work well.",
    passwordGood: "Long enough",
    passwordShort: "Use at least 12 characters.",
    stay: "Stay signed in on this device",
    stayHint:
      "Without it you sign in again after every reload. Not for shared devices.",
    reloaded:
      "You were signed out by the reload. Tick “Stay signed in” to avoid that.",
    withPasskey: "Sign in with a passkey",
    passkeyNow: "Sign in with passkey",
    withPassword: "Use password",
    another: "Another account",
    notDone: "Not signed in. You can also use your password.",
    joining: "You need an account to join “{group}”.",
    joiningAny: "You need an account to join the group.",
    toInvite: "Back to the invite",

    hobby:
      "FairBuddy is a free hobby project with room for {limit} people. If you have an invite to a group, open its link and you are in right away. If not, just ask:",
    name: "Your name",
    nameMissing: "Tell us who you are.",
    nameBad: "This name has characters that don't work here.",
    tooManyToday:
      "Too many people are asking today. Please try again tomorrow.",
    busy: "This cannot be sent right now. Please try again in a moment.",
    askedBody:
      "If you get in, we send {email} a password to start with. Look in the spam folder, too. If you already have an account, no email comes: just sign in.",
    inviteFull: "An invite does not help at the moment, either.",
    inviteUnknown:
      "That needs an invite that still works. Open the link of a new one, or try again in a moment.",
    fullBody:
      "FairBuddy is a small hobby project, so there is not always room. Without an account you can start right away: everything stays on this device.",
    chooseBody: "The one from our email was only for the start.",
    chooseNow: "Save and sign in",

    sendCode: "Send code",
    confirmNow: "Confirm",
    resetNow: "Set new password",
    codeMissing: "Enter all 6 digits.",
    forgotBody: "Tell us your email, and we send you a code for a new one.",

    sent: "We sent a code to {email}.",
    maybeSent: "If there is an account for {email}, a code is on its way.",
    confirmed: "Address confirmed. Sign in with your password now.",
    secondCode:
      "Address confirmed. We sent a second code for your new password.",
    spam: "Nothing there after a minute? Look in the spam folder.",
    wrongAddress: "Wrong address?",

    noAccount: "New here?",
    hasAccount: "You already have an account?",
    tryIt: "Try it without an account",
    toTrial: "Go on without an account",
    tryHint: "Everything stays on this device until you create an account.",
    noAccounts:
      "This version of FairBuddy has no accounts. Everything stays on this device.",
  },
  {
    signin: "Anmelden",
    signup: "Konto erstellen",
    forgot: "Passwort vergessen?",
    confirm: "Code eingeben",
    reset: "Neues Passwort setzen",
    ask: "Zugang anfragen",
    asked: "Deine Anfrage ist da",
    full: "Alle Plätze sind vergeben",
    choose: "Wähl dein Passwort",

    email: "E-Mail",
    password: "Passwort",
    newPassword: "Neues Passwort",
    emailBad: "Gib eine E-Mail-Adresse ein, zum Beispiel ada@example.com.",
    passwordMissing: "Gib dein Passwort ein.",
    passwordHint:
      "Mindestens 12 Zeichen. Ein paar Wörter hintereinander sind gut.",
    passwordGood: "Lang genug",
    passwordShort: "Nimm mindestens 12 Zeichen.",
    stay: "Auf diesem Gerät angemeldet bleiben",
    stayHint:
      "Sonst meldest du dich nach jedem Neuladen neu an. Nicht für geteilte Geräte.",
    reloaded:
      "Durch das Neuladen wurdest du abgemeldet. Mit „Angemeldet bleiben“ passiert das nicht.",
    withPasskey: "Mit einem Passkey anmelden",
    passkeyNow: "Mit Passkey anmelden",
    withPassword: "Mit Passwort",
    another: "Anderes Konto",
    notDone: "Nicht angemeldet. Mit deinem Passwort geht es auch.",
    joining: "Um „{group}“ beizutreten, brauchst du ein Konto.",
    joiningAny: "Um der Gruppe beizutreten, brauchst du ein Konto.",
    toInvite: "Zurück zur Einladung",

    hobby:
      "FairBuddy ist ein kostenloses Hobbyprojekt mit Platz für {limit} Leute. Hast du eine Einladung zu einer Gruppe, öffne ihren Link, und du bist sofort dabei. Wenn nicht, frag einfach an:",
    name: "Dein Name",
    nameMissing: "Sag uns, wer du bist.",
    nameBad: "Dieser Name enthält Zeichen, die hier nicht gehen.",
    tooManyToday: "Heute fragen zu viele an. Bitte versuche es morgen erneut.",
    busy: "Das lässt sich gerade nicht senden. Bitte versuche es gleich noch einmal.",
    askedBody:
      "Wenn es klappt, schicken wir ein Passwort für den Start an {email}. Schau auch in den Spam-Ordner. Hast du schon ein Konto, kommt keine E-Mail: Melde dich einfach an.",
    inviteFull: "Auch eine Einladung hilft im Moment nicht.",
    inviteUnknown:
      "Dafür brauchst du eine Einladung, die noch gilt. Öffne den Link einer neuen oder versuche es gleich noch einmal.",
    fullBody:
      "FairBuddy ist ein kleines Hobbyprojekt, deshalb ist nicht immer Platz. Ohne Konto kannst du sofort loslegen: Alles bleibt auf diesem Gerät.",
    chooseBody: "Das aus unserer E-Mail war nur für den Start.",
    chooseNow: "Speichern und anmelden",

    sendCode: "Code senden",
    confirmNow: "Bestätigen",
    resetNow: "Neues Passwort setzen",
    codeMissing: "Gib alle 6 Ziffern ein.",
    forgotBody:
      "Sag uns deine E-Mail, dann schicken wir dir einen Code für ein neues.",

    sent: "Wir haben einen Code an {email} geschickt.",
    maybeSent: "Falls es zu {email} ein Konto gibt, ist ein Code unterwegs.",
    confirmed: "Adresse bestätigt. Melde dich jetzt mit deinem Passwort an.",
    secondCode:
      "Adresse bestätigt. Wir haben einen zweiten Code für dein neues Passwort geschickt.",
    spam: "Nach einer Minute noch nichts da? Schau in den Spam-Ordner.",
    wrongAddress: "Falsche Adresse?",

    noAccount: "Neu hier?",
    hasAccount: "Du hast schon ein Konto?",
    tryIt: "Ohne Konto ausprobieren",
    toTrial: "Ohne Konto weitermachen",
    tryHint: "Alles bleibt auf diesem Gerät, bis du ein Konto erstellst.",
    noAccounts:
      "Diese Version von FairBuddy hat keine Konten. Alles bleibt auf diesem Gerät.",
  },
);
