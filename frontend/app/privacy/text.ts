import type { Language } from "../lib/i18n/core";

interface Section {
  title: string;
  text: string[];
}

export const TITLE: Record<Language, string> = {
  en: "Privacy",
  de: "Datenschutz",
};

export const CONTACT: Record<Language, { title: string; link: string }> = {
  en: { title: "Questions?", link: "Write to us on GitHub" },
  de: { title: "Fragen?", link: "Schreib uns auf GitHub" },
};

/** Who delivers the page and so sees the IP address of everybody: this site can be published in two places. */
const HOST =
  process.env.NEXT_PUBLIC_HOSTING === "aws"
    ? { name: "Amazon CloudFront", owner: "Amazon" }
    : { name: "GitHub Pages", owner: "GitHub" };

/** Has to stay true: who changes what is stored or sent changes this too. */
export const SECTIONS: Record<Language, Section[]> = {
  en: [
    {
      title: "What is stored, and where",
      text: [
        "With an account, FairBuddy stores your email address, your name, emoji and colour, your profile photo if you add one, your groups with their expenses and payments, the photos you add, and your payment details if you enter them. All of it is on servers of Amazon Web Services in Frankfurt, Germany.",
        "Your email address and password are kept by Amazon Cognito, the sign-in service. Nobody can read your password.",
        "If you sign in with a passkey, FairBuddy gets only its public key. Your face, your finger and your device code stay on your device. After you add or use a passkey, this browser remembers your email address, also when you sign out, until you choose “Another account” when you sign in. Where several sites share an address, such as github.io, the others could read it.",
        "Without an account, everything stays in this browser on this device. Nothing is sent to us.",
        "If you ask for access, your email address and the name you enter are stored for 30 days, or until you are let in. The owner of this site sees both and gets your address by email.",
      ],
    },
    {
      title: "Who sees what",
      text: [
        "The people in a group see everything in that group: names, profile photos, expenses, payments, photos and who changed what. They never see your email address.",
        "Anybody you share a group with can add you to another one. The people there see your name and your profile photo at once.",
        "Your payment details are shown only to people in your groups who owe you money.",
        "Whoever has an invite link sees the name of the group and of the person who invites, and can join until the link expires.",
      ],
    },
    {
      title: "No tracking",
      text: [
        "There are no ads, no analytics and no cookies. The app remembers your settings in your browser, and your sign-in if you choose to stay signed in.",
      ],
    },
    {
      title: "Other services",
      text: [
        `The website itself comes from ${HOST.name}. Like every web server, ${HOST.owner} sees your IP address when the page loads.`,
        "Exchange rates come from frankfurter.dev. It receives two currency codes, a date and your IP address, and only when you enter an expense in another currency.",
        "PayPal opens only when somebody taps the PayPal link. Your bank is involved only when somebody scans the QR code with a banking app. The QR code is made on your device.",
        "If you turn on notifications, they travel through the service of your browser, such as Google, Apple, Mozilla or Microsoft. It cannot read them, but it knows when one arrives. When you turn them off or sign out, this device gets no more. We delete its address with the next message. Names and amounts can appear on the lock screen; your phone can hide them there.",
      ],
    },
    {
      title: "How long",
      text: [
        "Your data stays until you delete it. Deleted groups and expenses can be restored for 30 days, then they are erased. Copies in our backups disappear up to 35 days later.",
        "To find faults and misuse, our servers note every request for 14 days: the internal number of your account, the time, whether it worked and how long it took. Your IP address, names and amounts are not in it.",
      ],
    },
    {
      title: "Take it with you, or delete it",
      text: [
        "Under Settings, “Your data” saves a backup file with all your groups. You can read it, keep it or restore it.",
        "Under Settings, “Delete account” erases your email address, your profile with its photo and your payment details at once. Your name stays in groups that you share with others, so that their sums still add up.",
        "Without an account, “Delete everything on this device” does the same for this browser.",
      ],
    },
  ],
  de: [
    {
      title: "Was gespeichert wird und wo",
      text: [
        "Mit einem Konto speichert FairBuddy deine E-Mail-Adresse, deinen Namen, dein Emoji und deine Farbe, dein Profilfoto, falls du eins hinzufügst, deine Gruppen mit ihren Ausgaben und Zahlungen, die Fotos, die du hinzufügst, und deine Zahlungsdaten, falls du sie einträgst. Alles liegt auf Servern von Amazon Web Services in Frankfurt.",
        "E-Mail-Adresse und Passwort verwaltet Amazon Cognito, der Dienst für die Anmeldung. Dein Passwort kann niemand lesen.",
        "Meldest du dich mit einem Passkey an, bekommt FairBuddy nur dessen öffentlichen Schlüssel. Gesicht, Finger und Gerätecode bleiben auf deinem Gerät. Wenn du einen Passkey hinzufügst oder nutzt, merkt sich dieser Browser deine E-Mail-Adresse, auch nach dem Abmelden, bis du beim Anmelden „Anderes Konto“ wählst. Wo sich mehrere Seiten eine Adresse teilen, zum Beispiel github.io, könnten die anderen sie lesen.",
        "Ohne Konto bleibt alles in diesem Browser auf diesem Gerät. Nichts davon wird an uns gesendet.",
        "Fragst du Zugang an, speichern wir deine E-Mail-Adresse und den Namen, den du eingibst, 30 Tage lang oder bis du dabei bist. Wem diese Seite gehört, sieht beides und bekommt deine Adresse per E-Mail.",
      ],
    },
    {
      title: "Wer was sieht",
      text: [
        "Die Leute in einer Gruppe sehen alles aus dieser Gruppe: Namen, Profilfotos, Ausgaben, Zahlungen, Fotos und wer was geändert hat. Deine E-Mail-Adresse sehen sie nie.",
        "Wer mit dir in einer Gruppe ist, kann dich in eine andere aufnehmen. Die Leute dort sehen dann sofort deinen Namen und dein Profilfoto.",
        "Deine Zahlungsdaten sehen nur Leute aus deinen Gruppen, die dir Geld schulden.",
        "Wer einen Einladungslink hat, sieht den Namen der Gruppe und der Person, die einlädt, und kann beitreten, bis der Link abläuft.",
      ],
    },
    {
      title: "Kein Tracking",
      text: [
        "Es gibt keine Werbung, keine Auswertung und keine Cookies. Die App merkt sich deine Einstellungen in deinem Browser und deine Anmeldung, wenn du angemeldet bleiben möchtest.",
      ],
    },
    {
      title: "Andere Dienste",
      text: [
        `Die Website selbst kommt von ${HOST.name}. Wie jeder Webserver sieht ${HOST.owner} beim Laden deine IP-Adresse.`,
        "Wechselkurse kommen von frankfurter.dev. Der Dienst bekommt zwei Währungskürzel, ein Datum und deine IP-Adresse, und nur dann, wenn du eine Ausgabe in einer anderen Währung einträgst.",
        "PayPal öffnet sich nur, wenn jemand auf den PayPal-Link tippt. Deine Bank ist nur beteiligt, wenn jemand den QR-Code mit einer Banking-App scannt. Der QR-Code entsteht auf deinem Gerät.",
        "Wenn du Benachrichtigungen einschaltest, laufen sie über den Dienst deines Browsers, etwa von Google, Apple, Mozilla oder Microsoft. Er kann sie nicht lesen, weiß aber, wann eine kommt. Schaltest du sie aus oder meldest dich ab, bekommt dieses Gerät keine mehr. Seine Adresse löschen wir mit der nächsten Nachricht. Namen und Beträge können auf dem Sperrbildschirm stehen; dein Telefon kann sie dort verbergen.",
      ],
    },
    {
      title: "Wie lange",
      text: [
        "Deine Daten bleiben, bis du sie löschst. Gelöschte Gruppen und Ausgaben lassen sich 30 Tage lang wiederherstellen, danach werden sie entfernt. Kopien in unseren Sicherungen verschwinden bis zu 35 Tage später.",
        "Um Fehler und Missbrauch zu finden, notieren unsere Server jede Anfrage für 14 Tage: die interne Nummer deines Kontos, die Uhrzeit, ob es geklappt hat und wie lange es gedauert hat. Deine IP-Adresse, Namen und Beträge stehen nicht darin.",
      ],
    },
    {
      title: "Mitnehmen oder löschen",
      text: [
        "In den Einstellungen speichert „Deine Daten“ eine Sicherung mit all deinen Gruppen. Du kannst sie lesen, aufheben oder wieder einspielen.",
        "In den Einstellungen löscht „Konto löschen“ sofort deine E-Mail-Adresse, dein Profil mit dem Foto und deine Zahlungsdaten. Dein Name bleibt in Gruppen, die du mit anderen teilst, damit deren Summen weiter stimmen.",
        "Ohne Konto macht „Alles auf diesem Gerät löschen“ dasselbe für diesen Browser.",
      ],
    },
  ],
};
