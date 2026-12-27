import { defineMessages } from "../../lib/i18n/core";

export const messages = defineMessages(
  {
    offer: "Sign in faster next time: with your face, finger or device code.",
    ownDevice: "Only on your own device: whoever unlocks it can sign in.",
    notNow: "Not now",

    title: "Passkeys",
    body: "Sign in with your face, finger or device code instead of your password.",
    notHere:
      "Passkeys do not work in this browser or at this address. Elsewhere yours still sign you in.",
    notSure: "Not sure? Remove them all. You can add new ones at any time.",
    add: "Add passkey",
    added: "Passkey added. Next time you sign in with it.",
    full: "20 passkeys are the most",
    addedOn: "Added on {date} at {time}",
    thisDevice: "This device",
    none: "No passkeys yet",
    loadFailed: "The passkeys could not be loaded",

    remove: "Remove",
    removeOf: "Remove: {name}, {date}, {time}",
    removeTitle: "Remove this passkey?",
    removeBody:
      "You can then no longer sign in with “{name}”, added on {date} at {time}. Your password and your other passkeys stay.",
    removeLast:
      "You can then no longer sign in with “{name}”, added on {date} at {time}. Your password stays.",
    removed:
      "Passkey removed. Devices that are signed in stay signed in until you sign out everywhere.",
    removedAlone:
      "Passkey removed. Your other devices are signed out within 30 minutes.",
    everywhere: "Sign out everywhere",

    passwordAgain: "Enter your password",
    password: "Password",
    passwordMissing: "Enter your password.",

    passwordDone: "Your password is changed",
    alsoHave: {
      one: "You also have {count} passkey. It still signs you in. Remove it if you don't know it.",
      other:
        "You also have {count} passkeys. They still sign you in. Remove those you don't know.",
    },
    mayHave:
      "If you have passkeys, they still sign you in. Check whether you know them all.",
    othersMayStay:
      "Other devices may still be signed in. “Sign out everywhere” in Settings ends that.",
    show: "Show passkeys",
    goOn: "Continue",
  },
  {
    offer:
      "Melde dich nächstes Mal schneller an: mit Gesicht, Finger oder Gerätecode.",
    ownDevice: "Nur auf deinem Gerät: Wer es entsperrt, kann sich anmelden.",
    notNow: "Jetzt nicht",

    title: "Passkeys",
    body: "Melde dich mit Gesicht, Finger oder Gerätecode an statt mit deinem Passwort.",
    notHere:
      "In diesem Browser oder unter dieser Adresse gehen Passkeys nicht. Anderswo kannst du dich mit deinen weiter anmelden.",
    notSure:
      "Nicht sicher? Entferne alle. Neue kannst du jederzeit hinzufügen.",
    add: "Passkey hinzufügen",
    added: "Passkey hinzugefügt. Damit meldest du dich nächstes Mal an.",
    full: "Mehr als 20 Passkeys gehen nicht",
    addedOn: "Hinzugefügt am {date} um {time}",
    thisDevice: "Dieses Gerät",
    none: "Noch keine Passkeys",
    loadFailed: "Die Passkeys konnten nicht geladen werden",

    remove: "Entfernen",
    removeOf: "Entfernen: {name}, {date}, {time}",
    removeTitle: "Diesen Passkey entfernen?",
    removeBody:
      "Mit „{name}“, hinzugefügt am {date} um {time}, kannst du dich dann nicht mehr anmelden. Dein Passwort und deine anderen Passkeys bleiben.",
    removeLast:
      "Mit „{name}“, hinzugefügt am {date} um {time}, kannst du dich dann nicht mehr anmelden. Dein Passwort bleibt.",
    removed:
      "Passkey entfernt. Angemeldete Geräte bleiben angemeldet, bis du dich überall abmeldest.",
    removedAlone:
      "Passkey entfernt. Deine anderen Geräte werden innerhalb von 30 Minuten abgemeldet.",
    everywhere: "Überall abmelden",

    passwordAgain: "Passwort eingeben",
    password: "Passwort",
    passwordMissing: "Gib dein Passwort ein.",

    passwordDone: "Dein Passwort ist geändert",
    alsoHave: {
      one: "Du hast auch {count} Passkey. Damit kann man sich weiter anmelden. Entferne ihn, wenn du ihn nicht kennst.",
      other:
        "Du hast auch {count} Passkeys. Damit kann man sich weiter anmelden. Entferne alle, die du nicht kennst.",
    },
    mayHave:
      "Falls du Passkeys hast, kann man sich damit weiter anmelden. Prüfe, ob du alle kennst.",
    othersMayStay:
      "Andere Geräte sind vielleicht noch angemeldet. „Überall abmelden“ in den Einstellungen beendet das.",
    show: "Passkeys ansehen",
    goOn: "Weiter",
  },
);
