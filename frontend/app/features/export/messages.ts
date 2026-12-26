import { defineMessages } from "../../lib/i18n/core";

/** The columns of the table; `{currency}` is filled in by `toCsv`. */
export const columns = defineMessages(
  {
    date: "Date",
    title: "Title",
    category: "Category",
    kind: "Kind",
    amount: "Amount",
    currency: "Currency",
    rate: "Rate",
    baseAmount: "Amount in {currency}",
    paidBy: "Paid by",
  },
  {
    date: "Datum",
    title: "Titel",
    category: "Kategorie",
    kind: "Art",
    amount: "Betrag",
    currency: "Währung",
    rate: "Kurs",
    baseAmount: "Betrag in {currency}",
    paidBy: "Bezahlt von",
  },
);
