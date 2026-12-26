import { defineMessages } from "../../lib/i18n/core";

export const messages = defineMessages(
  {
    balances: "Balances",
    whoPays: "Who pays whom",
    whoPaysHint: "The fewest payments that settle everything.",
    otherPayment: "Record another payment",
    summary: "Share summary",
    turn: "Who pays next: {name}",
    turnYou: "Who pays next: you",
    turnHint: "Owes the most right now",
    turnHintYou: "You owe the most right now",
    settledBody: "Nobody owes anybody.",
  },
  {
    balances: "Salden",
    whoPays: "Wer zahlt wem",
    whoPaysHint: "So sind es am wenigsten Zahlungen.",
    otherPayment: "Andere Zahlung eintragen",
    summary: "Übersicht teilen",
    turn: "Als Nächstes zahlt {name}",
    turnYou: "Als Nächstes zahlst du",
    turnHint: "Schuldet gerade am meisten",
    turnHintYou: "Du schuldest gerade am meisten",
    settledBody: "Niemand schuldet etwas.",
  },
);
