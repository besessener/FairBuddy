import type { CurrencyCode, Minor } from "../client";
import { divideRounded } from "../domain/convert";
import { exponentOf } from "../domain/currencies";
import { isCurrency } from "../domain/currencyList";
import { LIMITS } from "../domain/limits";

export type Parsed =
  | { minor: Minor; calculated: boolean }
  | { error: "empty" | "syntax" | "range" };

/** An exact fraction, so that 10 / 3 × 3 is 10 again. */
interface Fraction {
  num: bigint;
  den: bigint;
}

const OPERATORS: Readonly<Record<string, "+" | "-" | "*" | "/">> = {
  "+": "+",
  "-": "-",
  "−": "-",
  "*": "*",
  "×": "*",
  "/": "/",
  "÷": "/",
};
const NUMBER_OR_OPERATOR = /[0-9.,]+|[-+−*×/÷]/g;

/** Takes out white space, thousands apostrophes and everything that names a currency. */
function strip(text: string): string {
  return text
    .replace(/[\s'’]/g, "")
    .replace(/[A-Z]{3}/gi, (word) =>
      isCurrency(word.toUpperCase()) ? "" : word,
    )
    .replace(/(?:US|CA|R)?\p{Sc}|kr\.?|zł|kč|ft/giu, "");
}

/** Plain digits with at most one dot, or null when the separators make no sense. */
function normalize(text: string, currency: CurrencyCode): string | null {
  const last = Math.max(text.lastIndexOf("."), text.lastIndexOf(","));
  if (last === -1) return text;
  const decimal = text.charAt(last);
  const whole = text.slice(0, last);
  const fraction = text.slice(last + 1);
  if (whole + fraction === "") return null;
  const grouping = decimal === "." ? "," : ".";
  const ungroup = (digits: string, separator: string) => {
    const [first = "", ...groups] = digits.split(separator);
    const fits =
      /^[0-9]{1,3}$/.test(first) &&
      groups.every((group) => /^[0-9]{3}$/.test(group));
    return fits ? first + groups.join("") : null;
  };
  if (whole.includes(grouping)) {
    const digits = ungroup(whole, grouping);
    return digits === null ? null : `${digits}.${fraction}`;
  }
  const looksGrouped =
    /^[1-9][0-9]{0,2}$/.test(whole) &&
    fraction.length === 3 &&
    exponentOf(currency) < 3;
  if (whole.includes(decimal) || looksGrouped) return ungroup(text, decimal);
  return `${whole}.${fraction}`;
}

function toFraction(plain: string): Fraction {
  const [whole = "", decimals = ""] = plain.split(".");
  return { num: BigInt(whole + decimals), den: 10n ** BigInt(decimals.length) };
}

function combine(a: Fraction, operator: string, b: Fraction): Fraction {
  switch (operator) {
    case "+":
      return { num: a.num * b.den + b.num * a.den, den: a.den * b.den };
    case "-":
      return { num: a.num * b.den - b.num * a.den, den: a.den * b.den };
    case "*":
      return { num: a.num * b.num, den: a.den * b.den };
    default:
      return { num: a.num * b.den, den: a.den * b.num };
  }
}

/** Numbers and operators in turns, starting and ending with a number. */
function tokenize(text: string): string[] | null {
  const tokens = text.match(NUMBER_OR_OPERATOR) ?? [];
  if (tokens.join("") !== text) return null;
  const isOperator = (token: string) => token in OPERATORS;
  if (
    tokens.length % 2 === 0 &&
    tokens.length > 0 &&
    isOperator(tokens.at(-1) ?? "")
  )
    tokens.pop();
  return tokens.length % 2 === 1 &&
    tokens.every((token, index) => isOperator(token) === (index % 2 === 1))
    ? tokens
    : null;
}

/** Reads what people type or paste, also small sums such as `12,50 + 3 × 4`, multiplying and dividing first. */
export function parseAmount(text: string, currency: CurrencyCode): Parsed {
  const stripped = strip(text);
  if (stripped === "") return { error: "empty" };
  const tokens = tokenize(stripped);
  if (!tokens) return { error: "syntax" };
  let sum: Fraction = { num: 0n, den: 1n };
  let product: Fraction = { num: 1n, den: 1n };
  let pending = "+";
  for (let index = 0; index < tokens.length; index += 2) {
    const plain = normalize(tokens[index] ?? "", currency);
    if (plain === null) return { error: "syntax" };
    const operator =
      index === 0 ? "*" : (OPERATORS[tokens[index - 1] ?? ""] ?? "");
    if (operator === "+" || operator === "-") {
      sum = combine(sum, pending, product);
      pending = operator;
      product = toFraction(plain);
    } else {
      product = combine(product, operator, toFraction(plain));
    }
    if (product.den === 0n) return { error: "range" };
  }
  const { num, den } = combine(sum, pending, product);
  const minor = divideRounded(num * 10n ** BigInt(exponentOf(currency)), den);
  if (minor <= 0n || minor > BigInt(LIMITS.amount)) return { error: "range" };
  return { minor: Number(minor), calculated: tokens.length > 1 };
}

/** Basis points from 0 to 10000, or null. */
export function parsePercent(text: string): number | null {
  const plain = text.replace(/[\s%]/g, "").replace(",", ".");
  if (!/^(?:[0-9]+\.?[0-9]*|\.[0-9]+)$/.test(plain)) return null;
  const { num, den } = toFraction(plain);
  const points = divideRounded(num * 100n, den);
  return points <= 10_000n ? Number(points) : null;
}

const MAX_TEXT = 40;
const MAX_WHOLE_DIGITS = 9;

/** Text after a keypad key (`0` to `9`, `00`, `.` or `,`, `+ − × ÷`, `⌫`), or null when the key is rejected. */
export function pressKey(
  text: string,
  key: string,
  currency: CurrencyCode,
  separator: "." | ",",
): string | null {
  if (key === "⌫") return text === "" ? null : text.slice(0, -1);
  const number = /[0-9.,]*$/.exec(text)?.[0] ?? "";
  const before = text.slice(0, text.length - number.length);
  const [whole = "", decimals] = number.split(/[.,]/);
  let next: string;
  if (key in OPERATORS) {
    const start = number === "" ? text.slice(0, -1) : text.replace(/[.,]$/, "");
    if (start === "") return null;
    next = start + key;
  } else if (key === "." || key === ",") {
    if (decimals !== undefined || exponentOf(currency) === 0) return null;
    next = `${before}${whole || "0"}${separator}`;
  } else if (decimals === undefined) {
    const digits = (whole + key).replace(/^0+(?=[0-9])/, "");
    if (digits.length > MAX_WHOLE_DIGITS || digits === whole) return null;
    next = before + digits;
  } else {
    if (decimals.length + key.length > exponentOf(currency)) return null;
    next = text + key;
  }
  return next.length > MAX_TEXT ? null : next;
}
