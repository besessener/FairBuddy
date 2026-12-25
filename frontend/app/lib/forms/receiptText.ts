import type { CurrencyCode, Minor } from "../client";
import { exponentOf } from "../domain/currencies";
import { LIMITS } from "../domain/limits";
import { parseAmount } from "./amount";

interface ReceiptItem {
  name: string;
  /** Price of the line as text, the way it was printed. */
  price: string;
}
export interface Receipt {
  items: ReceiptItem[];
  /** The printed total, if there is one. */
  total: Minor | null;
}

/** Lines about the whole bill, in the languages somebody may travel with. */
const TOTAL =
  /^(?:(?:grand |order |bill )?(?:totale?|totaal|amount due|balance due|to pay|summe|suma|summa|gesamt(?:betrag|summe)?|zu zahlen|endbetrag|rechnungsbetrag|zahlbetrag|betrag|importe|montant|celkem|razem)|[aà] (?:payer|pagar)|da pagare)(?!\p{L})/iu;
/** Sums on the way, taxes and how it was paid. */
const NOT_AN_ITEM =
  /(?<!\p{L})(?:sub-?totale?|zwischensumme|netto?|brutto|gross|vat|tax|mwst|ust|\p{L}*steuer|iva|tva|change|cash|card|visa|mastercard|maestro|girocard|\p{L}*kartenzahlung|barzahlung|kreditkarte|ec|(?:ec-?)?karte|gegeben|ruckgeld|rückgeld|tel|phone|date|datum|uhr|receipt|invoice|rechnung|beleg|bon|table|tisch|iban)(?!\p{L})/iu;
/** Words that can be part of a dish as well, so they count only at the start: "Carta 49,50", but "Risotto à la carte". */
const PAID_WITH =
  /^(?:bar|carta|contanti|bancomat|efectivo|tarjeta|carte|cb|esp[eè]ces|resto|cambio|rendu)(?!\p{L})/iu;

/** "A 19% 54,03 10,27": the letter of a tax rate and its sums, but no word. */
function isTaxLine(name: string): boolean {
  const sums = name.match(/\d[.,]\d{2}(?!\d)/g) ?? [];
  const isRate = /^\p{L}\s*[=:]?\s*\d{1,2}(?:[.,]\d+)?\s*%/u.test(name);
  return isRate || (sums.length > 1 && !/\p{L}{3}/u.test(name));
}

/** A number at the end of a line, with a currency or the letter of a tax rate around it. */
const PRICE =
  /(?:^|\s)(-?)(?:[A-Z]{3}|\p{Sc})?\s?(\d{1,3}(?:[.,'’]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?)\s?(?:[A-Z]{3}|\p{Sc})?(?:\s?\*?[A-Z]\d?)?\*?$/u;

interface Line {
  name: string;
  price: string | null;
}

function readLine(text: string): Line {
  const found = PRICE.exec(text);
  if (!found) return { name: text, price: null };
  const [, minus, price = ""] = found;
  const name = text.slice(0, found.index);
  return minus ? { name: "", price: null } : { name, price };
}

/** "2 x Cola .....", "2x Cola" and "2 Cola" become "2 × Cola". */
function tidy(name: string): string {
  return name
    .replace(/^(\d{1,2})\s*(?:[x×*]\s*|\s)(?=\p{L})/iu, "$1 × ")
    .replace(/^1 × /, "")
    .replace(/[\s.:_…-]+$/u, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, LIMITS.itemName);
}

/** In a language we don't know, the total equals everything above it, and is repeated with how it was paid. */
function findTotal(sums: Minor[]): number {
  return sums.findLastIndex(
    (sum, index) =>
      index > 1 &&
      sum === sums[index + 1] &&
      sum === sums.slice(0, index).reduce((all, each) => all + each, 0),
  );
}

/**
 * Text copied from a photo of a receipt. The last number of a line is its price. Names and prices that
 * were copied as two columns are put together again. The person checks the result.
 */
export function readReceipt(text: string, currency: CurrencyCode): Receipt {
  const lines = text
    .split(/\r?\n/)
    .map((line) => readLine(line.replace(/\t/g, " ").trim()))
    .filter(({ name, price }) => name !== "" || price !== null);
  // Whole numbers are table numbers or dates as soon as there are real prices.
  const decimals = exponentOf(currency);
  const isExact = (price: string) =>
    decimals > 0 && new RegExp(`[.,]\\d{${decimals}}$`).test(price);
  const mustBeExact = lines.some(({ price }) => price && isExact(price));

  const items: ReceiptItem[] = [];
  const sums: Minor[] = [];
  let total: Minor | null = null;
  const add = (text: string, price: string) => {
    const parsed = parseAmount(price, currency);
    if (!("minor" in parsed)) return;
    const { minor } = parsed;
    const name = text.trim();
    if (TOTAL.test(name)) {
      total = minor;
      return;
    }
    const isItem =
      /\p{L}/u.test(name) &&
      !NOT_AN_ITEM.test(name) &&
      !PAID_WITH.test(name) &&
      !isTaxLine(name) &&
      // Behind the total, the same amount once more is how it was paid.
      minor !== total;
    if (!isItem) return;
    items.push({ name: tidy(name), price });
    sums.push(minor);
  };

  let names: string[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const { name, price } = lines[index]!;
    const isPrice = price !== null && (!mustBeExact || isExact(price));
    if (!isPrice) {
      names.push(name);
    } else if (name) {
      add(name, price);
      names = [];
    } else {
      // A run of prices belongs to as many names right above it.
      let end = index;
      while (lines[end + 1]?.name === "" && lines[end + 1]?.price) end += 1;
      const count = end - index + 1;
      const above = names.slice(-count);
      above.forEach((each, offset) => add(each, lines[index + offset]!.price!));
      names = [];
      index = end;
    }
  }
  const last = total === null ? findTotal(sums) : -1;
  if (last >= 0) {
    total = sums[last]!;
    items.length = last;
  }
  return { items: items.slice(0, LIMITS.items), total };
}
