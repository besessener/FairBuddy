import type { FieldCode } from "../../lib/client";
import type { Problem } from "../../lib/forms/draft";

/** Keys of the catalogue. */
type Key =
  | "noAmount"
  | "amountUnreadable"
  | "amountRange"
  | "noRate"
  | "titleLong"
  | "unreadable"
  | "payersOpen"
  | "splitOpen"
  | "partUnreadable"
  | "noPeople"
  | "noItems"
  | "leftGroup"
  | "dateRange"
  | "ruleTooOld"
  | "noteLong";

const CODES: Record<Problem["field"], Partial<Record<FieldCode, Key>>> = {
  amount: {
    required: "noAmount",
    format: "amountUnreadable",
    range: "amountRange",
  },
  rate: {},
  title: { length: "titleLong" },
  payers: {
    format: "partUnreadable",
    payer_sum: "payersOpen",
    archived_member: "leftGroup",
    unknown_member: "leftGroup",
  },
  split: {
    format: "partUnreadable",
    exact_sum: "splitOpen",
    percent_sum: "splitOpen",
    item_sum: "noItems",
    range: "partUnreadable",
    length: "titleLong",
    characters: "unreadable",
    archived_member: "leftGroup",
    unknown_member: "leftGroup",
  },
  // The day is fine, but not as the first one of a repeating expense.
  date: { rules: "ruleTooOld" },
  note: { length: "noteLong" },
};
const OTHERWISE: Record<Problem["field"], Key> = {
  amount: "amountRange",
  rate: "noRate",
  title: "unreadable",
  payers: "partUnreadable",
  split: "noPeople",
  date: "dateRange",
  note: "unreadable",
};

/** The text for what is wrong. `payersOpen` and `splitOpen` also take how much is missing. */
export function problemKey({ field, code }: Problem): Key {
  return CODES[field][code] ?? OTHERWISE[field];
}
