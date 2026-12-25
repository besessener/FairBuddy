import { defineMessages } from "../../../lib/i18n/core";

export const messages = defineMessages(
  {
    handle: "PayPal.Me name or link",
    handleHint:
      "You find it in the PayPal app under your profile. Not your email address.",
    handleBad:
      "Enter your PayPal.Me name or link. It has up to 20 letters and digits.",
    handleEmail:
      "This is an email address. FairBuddy needs your PayPal.Me name.",
    handleFind: "Find or create my PayPal.Me link",
    name: "Account holder",
    nameHint: "Exactly as on the bank account. Banks compare name and IBAN.",
    nameMissing: "Enter the name on the account.",
    nameLong: "The name has at most 70 characters.",
    nameBad: "Use only letters, digits and simple punctuation.",
    iban: "IBAN",
    ibanMissing: "Enter your IBAN.",
    characters:
      "An IBAN starts with two letters and has only letters and digits.",
    country: "This country isn't part of SEPA. Use Other instead.",
    size: "An IBAN from {country} has {length} characters, this one has {actual}.",
    checksum: "This IBAN has a typo. Please check it.",
    bic: "BIC",
    bicHint: "Transfers to this country need it. It is on your bank statement.",
    bicBad: "A BIC has 8 or 11 letters and digits.",
    bicMissing: "For this country the BIC is needed too.",
    other: "How can friends pay you?",
    otherExample: "Wero: same number as WhatsApp",
    otherMissing: "Write how friends can pay you.",
    otherLong: "At most 60 characters.",
    otherBad: "Links don't work here.",
    purpose:
      "FairBuddy uses it to build payment links and QR codes. It never moves money and never shares it with PayPal or a bank.",
    saved: "Payment details saved",
  },
  {
    handle: "PayPal.Me-Name oder -Link",
    handleHint:
      "Du findest ihn in der PayPal-App in deinem Profil. Nicht deine E-Mail-Adresse.",
    handleBad:
      "Gib deinen PayPal.Me-Namen oder -Link ein. Er hat bis zu 20 Buchstaben und Ziffern.",
    handleEmail:
      "Das ist eine E-Mail-Adresse. Gebraucht wird dein PayPal.Me-Name.",
    handleFind: "Meinen PayPal.Me-Link finden oder anlegen",
    name: "Kontoinhaber:in",
    nameHint: "Genau wie beim Bankkonto. Banken vergleichen Name und IBAN.",
    nameMissing: "Gib den Namen ein, auf den das Konto läuft.",
    nameLong: "Der Name hat höchstens 70 Zeichen.",
    nameBad: "Nimm nur Buchstaben, Ziffern und einfache Satzzeichen.",
    iban: "IBAN",
    ibanMissing: "Gib deine IBAN ein.",
    characters:
      "Eine IBAN beginnt mit zwei Buchstaben und hat nur Buchstaben und Ziffern.",
    country: "Dieses Land gehört nicht zu SEPA. Nutze stattdessen Anderes.",
    size: "Eine IBAN aus {country} hat {length} Zeichen, diese hat {actual}.",
    checksum: "In dieser IBAN ist ein Tippfehler. Bitte prüfen.",
    bic: "BIC",
    bicHint:
      "Für dieses Land gehört sie dazu. Sie steht auf deinem Kontoauszug.",
    bicBad: "Eine BIC hat 8 oder 11 Buchstaben und Ziffern.",
    bicMissing: "Für dieses Land braucht es auch die BIC.",
    other: "Wie können Freunde dir Geld schicken?",
    otherExample: "Wero: gleiche Nummer wie WhatsApp",
    otherMissing: "Schreib, wie Freunde dir Geld schicken können.",
    otherLong: "Höchstens 60 Zeichen.",
    otherBad: "Links gehen hier nicht.",
    purpose:
      "FairBuddy erstellt daraus Zahlungslinks und QR-Codes. Es bewegt kein Geld und gibt nichts an PayPal oder Banken weiter.",
    saved: "Zahlungsdaten gespeichert",
  },
);
