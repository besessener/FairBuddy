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

/** Lines about the whole bill and how it was paid, in English and German. */
const TOTAL =
  /^(?:grand |order |bill )?(?:total|amount due|balance due|to pay|summe|gesamt(?:betrag|summe)?|zu zahlen|endbetrag|rechnungsbetrag|betrag)\b/i;
const NOT_AN_ITEM =
  /\b(?:sub-?total|zwischensumme|netto?|brutto|gross|vat|tax|mwst|ust|steuer|change|cash|card|visa|mastercard|maestro|girocard|ec|karte|bar|gegeben|ruckgeld|rückgeld|tel|phone|date|datum|uhr|receipt|invoice|rechnung|beleg|bon|table|tisch|iban)\b/i;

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
  let total: Minor | null = null;
  const add = (name: string, price: string) => {
    const parsed = parseAmount(price, currency);
    if (!("minor" in parsed)) return;
    if (TOTAL.test(name.trim())) total = parsed.minor;
    else if (!NOT_AN_ITEM.test(name) && /\p{L}/u.test(name))
      items.push({ name: tidy(name), price });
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
  return { items: items.slice(0, LIMITS.items), total };
}
