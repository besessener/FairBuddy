import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, test } from "vitest";
import type {
  BankDetails,
  CurrencyCode,
  FieldCode,
  IsoDate,
  Member,
  MemberId,
  Minor,
  NewEntry,
  PerMember,
  RateString,
  RuleInterval,
  Split,
  Transfer,
  Ulid,
} from "../client";
import { epcPayload } from "../payments/bank";
import { checkPaymentField, type PaymentField } from "../payments/details";
import { paypalUrl } from "../payments/paypal";
import { convert } from "./convert";
import { CURRENCIES, exponentOf } from "./currencies";
import { effect, validateEntry } from "./entry";
import { seed } from "./ids";
import { occurrence, occurrenceId } from "./schedule";
import { allocate, splitError, splitWeights } from "./split";
import { checkText, type TextFieldName } from "./text";
import { transfers } from "./transfers";

interface Case<I, O> {
  name: string;
  input: I;
  output?: O;
  error?: FieldCode;
}

/** Mutation tests run in a copy of this folder, so the way up to the repository differs. */
function vectorFolder(from: string): string {
  const folder = join(from, "tests", "vectors");
  return existsSync(folder) ? folder : vectorFolder(dirname(from));
}
const FOLDER = vectorFolder(process.cwd());

function load<I, O>(name: string): Case<I, O>[] {
  const file = JSON.parse(
    readFileSync(join(FOLDER, `${name}.json`), "utf8"),
  ) as {
    version: number;
    function: string;
    cases: Case<I, O>[];
  };
  expect(Object.keys(file).sort()).toEqual(["cases", "function", "version"]);
  expect([file.version, file.function]).toEqual([1, name]);
  for (const one of file.cases) {
    const rest = Object.keys(one).filter(
      (key) => key !== "name" && key !== "input",
    );
    expect([["output"], ["error"]]).toContainEqual(rest);
  }
  return file.cases;
}

/** Runs a file: `run` returns the output, or the code of the first problem as `{ error }`. */
function vectors<I, O>(
  name: string,
  run: (input: I) => { output: O } | { error: FieldCode | undefined },
): void {
  describe(name, () => {
    test.each(load<I, O>(name))("$name", ({ input, output, error }) => {
      expect(run(input)).toEqual(error === undefined ? { output } : { error });
    });
  });
}

test("every vector file is used here or in the tests of the API client", () => {
  const known = [
    "convert",
    "currencies",
    "entry",
    "paymentDetails",
    "paymentLinks",
    "scenario",
    "schedule",
    "split",
    "text",
    "transfers",
  ];
  const files = readdirSync(FOLDER).map((file) => file.replace(/\.json$/, ""));
  expect(files.filter((file) => !known.includes(file))).toEqual([]);
});

vectors<
  { entryId: Ulid; amount: Minor; baseAmount: Minor; split: Split },
  PerMember
>("split", (input) => {
  const problem = splitError(input.split, input.amount);
  if (problem) return { error: problem.code };
  return {
    output: allocate(
      input.baseAmount,
      splitWeights(input.split),
      seed(input.entryId),
    ),
  };
});

vectors<
  { entry: NewEntry; baseCurrency: CurrencyCode; members: MemberId[] },
  ReturnType<typeof effect>
>("entry", ({ entry, baseCurrency, members }) => {
  const group = {
    currency: baseCurrency,
    members: members.map((id) => ({ id, archived: false }) as Member),
  };
  const problems = validateEntry(entry, group, null, "2026-06-15");
  return problems.length > 0
    ? { error: problems[0]?.code }
    : { output: effect(entry) };
});

vectors<
  { amount: Minor; rate: RateString; from: CurrencyCode; to: CurrencyCode },
  Minor
>("convert", ({ amount, rate, from, to }) => ({
  output: convert(amount, rate, from, to),
}));

vectors<{ balances: PerMember }, Transfer[]>("transfers", ({ balances }) => ({
  output: transfers(balances),
}));

vectors<
  { ruleId: Ulid; start: IsoDate; every: RuleInterval; count: number },
  { date: IsoDate; id: Ulid }[]
>("schedule", ({ ruleId, start, every, count }) => ({
  output: Array.from({ length: count }, (_, k) => {
    const date = occurrence(start, every, k);
    return { date, id: occurrenceId(ruleId, k, date) };
  }),
}));

vectors<Record<string, never>, Record<CurrencyCode, number>>(
  "currencies",
  () => ({
    output: Object.fromEntries(
      CURRENCIES.map((code) => [code, exponentOf(code)]),
    ),
  }),
);

const checked = (result: { value: string } | { error: FieldCode }) =>
  "value" in result ? { output: result.value } : result;

vectors<{ field: TextFieldName; text: string }, string>(
  "text",
  ({ field, text }) => checked(checkText(field, text)),
);

vectors<{ field: PaymentField; text: string }, string>(
  "paymentDetails",
  ({ field, text }) => checked(checkPaymentField(field, text)),
);

type LinkInput =
  | { handle: string; amount: Minor; currency: CurrencyCode }
  | { account: BankDetails; cents: Minor; reference: string };
vectors<LinkInput, string | null>("paymentLinks", (input) => {
  if ("handle" in input)
    return { output: paypalUrl(input.handle, input.amount, input.currency) };
  const bytes = epcPayload(input.account, input.cents, input.reference);
  return {
    output: bytes && new TextDecoder("utf-8", { fatal: true }).decode(bytes),
  };
});
