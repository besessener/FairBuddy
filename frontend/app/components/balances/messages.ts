import { defineMessages } from "../../lib/i18n/core";

export const messages = defineMessages(
  {
    meBack: "get back",
    meOwe: "owe",
    otherBack: "gets back",
    otherOwes: "owes",
    youPay: "You pay {name}",
    paysYou: "{name} pays you",
    pays: "{a} pays {b}",
    why: "Why these payments?",
    whyText:
      "{a} owes {x} in total, {b} gets back {y}. So {a} pays {b}, even if they never bought anything from each other.",
    whyFromYou:
      "You owe {x} in total, {b} gets back {y}. So you pay {b}, even if you never bought anything from each other.",
    whyToYou:
      "{a} owes {x} in total, you get back {y}. So {a} pays you, even if you never bought anything from each other.",
    allPayments: {
      one: "Show {count} payment",
      other: "Show all {count} payments",
    },
    whoPays: "Who pays whom",
    balances: "Balances",
  },
  {
    meBack: "bekommst",
    meOwe: "schuldest",
    otherBack: "bekommt",
    otherOwes: "schuldet",
    youPay: "Du zahlst an {name}",
    paysYou: "{name} zahlt an dich",
    pays: "{a} zahlt an {b}",
    why: "Warum diese Zahlungen?",
    whyText:
      "{a} schuldet insgesamt {x}, {b} bekommt {y}. Deshalb zahlt {a} an {b}, auch wenn die beiden nie etwas voneinander gekauft haben.",
    whyFromYou:
      "Du schuldest insgesamt {x}, {b} bekommt {y}. Deshalb zahlst du an {b}, auch wenn ihr nie etwas voneinander gekauft habt.",
    whyToYou:
      "{a} schuldet insgesamt {x}, du bekommst {y}. Deshalb zahlt {a} an dich, auch wenn ihr nie etwas voneinander gekauft habt.",
    allPayments: {
      one: "{count} Zahlung zeigen",
      other: "Alle {count} Zahlungen zeigen",
    },
    whoPays: "Wer zahlt wem",
    balances: "Salden",
  },
);
