import { defineMessages } from "../../lib/i18n/core";

export const messages = defineMessages(
  {
    everyWeek: "Every week on {day}",
    everyMonth: "Every month on the {day}",
    everyMonthLast: "Every month on the {day}, or the last day",
    everyYear: "Every year on {date}",
    next: "Next: {date}",
    until: "until {date}",
    paused: "Paused",
    ended: "Ended",
    more: "Options for {title}",
    pause: "Pause",
    resume: "Resume",
    edit: "Change",
    remove: "Delete",
    pausedToast: "{title} is paused.",
    resumedToast: "{title} repeats again.",
    removedToast: "{title} no longer repeats.",
    changedToast: "Saved. Next: {date}",
    changedEnd: "Saved. It does not come back.",
    payerLeft: "Who pays for “{title}” now?",
    nobodyLeft: "Everybody who shared this has left.",
    choosePayer: "Choose who pays",
    payer: "Paid by",

    rhythm: "How often",
    week: "Weekly",
    month: "Monthly",
    year: "Yearly",
    start: "First day",
    end: "Last day (optional)",
    endHint: "Leave it empty and it goes on until you stop it.",
    startMissing: "Choose the first day.",
    endEarly: "The last day has to be after the first.",
    amountHint:
      "To change the amount or the split, edit the latest of its expenses and choose “This and all future”.",
    amountHintNew:
      "To change the amount or the split, delete this and turn on Repeat in a new expense.",

    removeTitle: "Stop repeating “{title}”?",
    removeBody:
      "Somebody in it has left the group, so this cannot be undone. The expenses it added stay.",
    emptyTitle: "Nothing repeats yet",
    emptyBody:
      "Rent, internet, a shared subscription: add an expense and turn on Repeat.",
  },
  {
    everyWeek: "Jede Woche am {day}",
    everyMonth: "Jeden Monat am {day}",
    everyMonthLast: "Jeden Monat am {day} oder am letzten Tag",
    everyYear: "Jedes Jahr am {date}",
    next: "Nächstes Mal: {date}",
    until: "bis {date}",
    paused: "Pausiert",
    ended: "Beendet",
    more: "Optionen für {title}",
    pause: "Pausieren",
    resume: "Fortsetzen",
    edit: "Ändern",
    remove: "Löschen",
    pausedToast: "{title} macht Pause.",
    resumedToast: "{title} wiederholt sich wieder.",
    removedToast: "{title} wiederholt sich nicht mehr.",
    changedToast: "Gespeichert. Nächstes Mal: {date}",
    changedEnd: "Gespeichert. Es kommt nicht wieder.",
    payerLeft: "Wer bezahlt „{title}“ jetzt?",
    nobodyLeft: "Alle, die sich das geteilt haben, sind gegangen.",
    choosePayer: "Auswählen, wer bezahlt",
    payer: "Bezahlt von",

    rhythm: "Wie oft",
    week: "Wöchentlich",
    month: "Monatlich",
    year: "Jährlich",
    start: "Erster Tag",
    end: "Letzter Tag (optional)",
    endHint: "Ohne letzten Tag geht es weiter, bis du es beendest.",
    startMissing: "Wähl den ersten Tag aus.",
    endEarly: "Der letzte Tag muss nach dem ersten liegen.",
    amountHint:
      "Betrag oder Aufteilung ändern: Bearbeite die neueste Ausgabe davon und wähle „Diese und alle künftigen“.",
    amountHintNew:
      "Betrag oder Aufteilung ändern: Lösch das hier und schalte bei einer neuen Ausgabe Wiederholen an.",

    removeTitle: "„{title}“ nicht mehr wiederholen?",
    removeBody:
      "Jemand daraus ist nicht mehr in der Gruppe, deshalb lässt sich das nicht rückgängig machen. Die Ausgaben, die schon da sind, bleiben.",
    emptyTitle: "Noch wiederholt sich nichts",
    emptyBody:
      "Miete, Internet, ein gemeinsames Abo: Trag eine Ausgabe ein und schalte Wiederholen an.",
  },
);
