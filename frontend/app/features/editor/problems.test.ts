import { expect, it } from "vitest";

import type { FieldCode } from "../../lib/client";
import { problemKey } from "./problems";

it.each<[Parameters<typeof problemKey>[0]["field"], FieldCode, string]>([
  ["amount", "required", "noAmount"],
  ["amount", "format", "amountUnreadable"],
  ["amount", "range", "amountRange"],
  ["amount", "characters", "amountRange"],
  ["rate", "range", "noRate"],
  ["title", "length", "titleLong"],
  ["title", "characters", "unreadable"],
  ["payers", "format", "partUnreadable"],
  ["payers", "payer_sum", "payersOpen"],
  ["payers", "archived_member", "leftGroup"],
  ["payers", "unknown_member", "leftGroup"],
  ["payers", "range", "partUnreadable"],
  ["split", "format", "partUnreadable"],
  ["split", "exact_sum", "splitOpen"],
  ["split", "percent_sum", "splitOpen"],
  ["split", "item_sum", "noItems"],
  ["split", "range", "partUnreadable"],
  ["split", "length", "titleLong"],
  ["split", "characters", "unreadable"],
  ["split", "archived_member", "leftGroup"],
  ["split", "unknown_member", "leftGroup"],
  ["split", "required", "noPeople"],
  ["date", "range", "dateRange"],
  ["date", "rules", "ruleTooOld"],
  ["note", "length", "noteLong"],
  ["note", "characters", "unreadable"],
])("%s with %s says %s", (field, code, key) => {
  expect(problemKey({ field, code })).toBe(key);
});
