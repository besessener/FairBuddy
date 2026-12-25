import { defineMessages } from "../lib/i18n/core";

// One catalogue per part, because only some of them reach the browser as code.

export const hero = defineMessages(
  {
    claim: "Split · settle · stay friends",
  },
  {
    claim: "Teilen · ausgleichen · Freunde bleiben",
  },
);

export const receipt = defineMessages(
  {
    pizza: "Pizza night",
    paid: "Ben paid",
    friends: { one: "{count} friend", other: "{count} friends" },
    howMany: "How many friends share the pizza?",
    each: "each",
    even: "It divides evenly.",
    leftOver: {
      one: "{count} cent is left over, so one friend pays a cent more.",
      other: "{count} cents are left over, so {count} friends pay a cent more.",
    },
  },
  {
    pizza: "Pizzaabend",
    paid: "Ben hat bezahlt",
    friends: { one: "{count} Person", other: "{count} Freunde" },
    howMany: "Wie viele Freunde teilen sich die Pizza?",
    each: "pro Person",
    even: "Das geht glatt auf.",
    leftOver: {
      one: "{count} Cent bleibt übrig, also zahlt einer von euch einen Cent mehr.",
      other:
        "{count} Cent bleiben übrig, also zahlen {count} von euch einen Cent mehr.",
    },
  },
);

export const start = defineMessages(
  {
    withEmail: "Continue with email",
    tryIt: "Try it without an account",
    example: "Look around an example",
  },
  {
    withEmail: "Mit E-Mail weiter",
    tryIt: "Ohne Konto ausprobieren",
    example: "Beispiel ansehen",
  },
);

export const pieces = defineMessages(
  {
    addTitle: "Add an expense in seconds.",
    settleTitle: "Settle up with the fewest payments.",
    payTitle: "Pay by PayPal or bank QR code.",
    dinner: "Dinner",
    youPaid: "You paid",
    taxi: "Taxi",
    miaPaid: "Mia paid",
    back: "you get back {amount}",
    owe: "you owe {amount}",
    benPays: "Ben pays you",
    miaPays: "Mia pays you",
    paypal: "PayPal",
    paypalHow: "opens with the amount",
    bank: "Bank QR code",
    bankHow: "scan it in the banking app",
  },
  {
    addTitle: "Ausgaben in Sekunden eintragen.",
    settleTitle: "Mit möglichst wenigen Zahlungen ausgleichen.",
    payTitle: "Per PayPal oder Bank-QR-Code bezahlen.",
    dinner: "Abendessen",
    youPaid: "Du hast bezahlt",
    taxi: "Taxi",
    miaPaid: "Mia hat bezahlt",
    back: "du bekommst {amount}",
    owe: "du schuldest {amount}",
    benPays: "Ben zahlt dir",
    miaPays: "Mia zahlt dir",
    paypal: "PayPal",
    paypalHow: "öffnet sich mit dem Betrag",
    bank: "Bank-QR-Code",
    bankHow: "in der Banking-App scannen",
  },
);
