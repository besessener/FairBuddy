import type { Entry, Group, Minor, PerMember } from "../client";
import { exponentOf, toDecimal } from "../domain/currencies";
import { byAscii } from "../domain/ids";
import { spending } from "../ledger";

const BOM = "\ufeff";

/**
 * The columns are date, title, category, kind, amount, currency, rate, baseAmount, paidBy and one share per member.
 * `labels` translates these names, the kinds and the categories; `{currency}` in a label is filled in.
 * Money back is negative, so that every column adds up.
 */
export function toCsv(
  group: Group,
  entries: Entry[],
  language: "en" | "de",
  labels: Record<string, string>,
): string {
  const [separator, point] = language === "de" ? [";", ","] : [",", "."];
  const names = new Map(group.members.map(({ id, name }) => [id, name]));
  const label = (key: string) =>
    (labels[key] ?? key).replace("{currency}", group.currency);

  const quote = (value: string) =>
    value.includes(separator) || /["\r\n]/.test(value)
      ? `"${value.replaceAll('"', '""')}"`
      : value;
  // An apostrophe keeps spreadsheets from running text as a formula. In the middle too: a program that expects another
  // separator starts a new cell there, and drops a quote at its start.
  const text = (value: string) =>
    quote(value.replace(/^(?=[=+\-@\t\r])|[;,\t][\s"]*(?=[=+\-@])/g, "$&'"));
  const number = (value: string) => quote(value.replace(".", point));
  const money = (amount: Minor, currency: string) =>
    number(toDecimal(amount, exponentOf(currency)));

  const paidBy = (payers: PerMember, currency: string) => {
    const paid = Object.entries(payers).sort(([a], [b]) => byAscii(a, b));
    if (paid.length === 1)
      return paid.map(([id]) => names.get(id) ?? "").join("");
    return paid
      .map(
        ([id, amount]) =>
          `${names.get(id) ?? ""} ${toDecimal(amount, exponentOf(currency)).replace(".", point)}`,
      )
      .join(" + ");
  };

  const head = [
    "date",
    "title",
    "category",
    "kind",
    "amount",
    "currency",
    "rate",
    "baseAmount",
    "paidBy",
  ];
  const rows = entries.map((entry) => {
    const sign = spending(entry) || 1;
    return [
      entry.date,
      text(entry.title),
      text(entry.category ? label(entry.category) : ""),
      text(label(entry.kind)),
      money(sign * entry.amount, entry.currency),
      entry.currency,
      number(entry.rate ?? ""),
      money(sign * entry.baseAmount, entry.baseCurrency),
      text(paidBy(entry.payers, entry.currency)),
      ...group.members.map(({ id }) =>
        money(sign * (entry.shares[id] ?? 0), entry.baseCurrency),
      ),
    ];
  });
  const header = [
    ...head.map((key) => text(label(key))),
    ...group.members.map(({ name }) => text(name)),
  ];
  return (
    BOM + [header, ...rows].map((row) => `${row.join(separator)}\r\n`).join("")
  );
}
