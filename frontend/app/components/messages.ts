import { defineMessages } from "../lib/i18n/core";

export const messages = defineMessages(
  {
    dismiss: "Close message",
    messages: "Messages",
    undo: "Undo",
    undone: "Undone",
    busy: "One moment…",
    undoKey: "Undo with {key}+Z",
    getBack: "You get back",
    owe: "You owe",
    allSettled: "All settled up",
    youSettled: "You're settled up",
    othersOpen: {
      one: "{count} payment between others is still open",
      other: "{count} payments between others are still open",
    },
    even: "It evens out",
    settleUp: "Settle up",
    settleWith: "Settle up with {name}",
    payments: { one: "{count} payment", other: "{count} payments" },
    both: "{back} owed to you, you owe {owe}",
    noStorage:
      "This browser saves nothing. Your entries last until you close this page.",
  },
  {
    dismiss: "Meldung schließen",
    messages: "Meldungen",
    undo: "Rückgängig",
    undone: "Rückgängig gemacht",
    busy: "Einen Moment …",
    undoKey: "Rückgängig mit {key}+Z",
    getBack: "Du bekommst zurück",
    owe: "Du schuldest",
    allSettled: "Alles ausgeglichen",
    youSettled: "Du bist quitt",
    othersOpen: {
      one: "{count} Zahlung zwischen anderen ist noch offen",
      other: "{count} Zahlungen zwischen anderen sind noch offen",
    },
    even: "Es gleicht sich aus",
    settleUp: "Ausgleichen",
    settleWith: "Mit {name} ausgleichen",
    payments: { one: "{count} Zahlung", other: "{count} Zahlungen" },
    both: "{back} bekommst du, {owe} schuldest du",
    noStorage:
      "Dieser Browser speichert nichts. Deine Einträge bleiben, bis du die Seite schließt.",
  },
);
