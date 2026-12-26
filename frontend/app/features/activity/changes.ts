import type {
  Activity,
  ActivityChange,
  Category,
  Color,
  CurrencyCode,
  EntryKind,
  IsoDate,
  Minor,
} from "../../lib/client";
import { messages } from "./messages";

/** How values are written in the language of the reader. */
export interface Writer {
  money(amount: Minor, currency: CurrencyCode): string;
  date(date: IsoDate): string;
  category(category: Category): string;
  color(color: Color): string;
  kind(kind: EntryKind): string;
}

type Field = Exclude<ActivityChange["field"], "confirmed">;

export interface ShownChange {
  field: Field;
  /** Null for what has no value to show, such as a note. */
  values: { from: string; to: string } | null;
}

/** The changes of a record as "40.00 to 48.00"; an amount is in the currency it had at the time. */
export function shownChanges(
  { changes, entry }: Pick<Activity, "changes" | "entry">,
  write: Writer,
): ShownChange[] {
  const currency = changes.find(({ field }) => field === "currency");
  const text = (
    field: ActivityChange["field"],
    value: ActivityChange["from"],
    code: string,
  ) => {
    if (value === null || value === "") return "–";
    if (field === "amount") return write.money(Number(value), code);
    const string = String(value);
    if (field === "date") return write.date(string);
    if (field === "category") return write.category(string as Category);
    if (field === "color") return write.color(string as Color);
    if (field === "kind") return write.kind(string as EntryKind);
    return string;
  };
  const hasAmount = changes.some(({ field }) => field === "amount");
  return changes
    .filter(
      (change): change is ActivityChange & { field: Field } =>
        // Whether a payment arrived is told by the sentence.
        change.field !== "confirmed" &&
        // A newer version of the app can have recorded more than this one knows.
        change.field in messages.en &&
        (change.field !== "currency" || !hasAmount),
    )
    .map(({ field, from, to }) => {
      if (from === null && to === null) return { field, values: null };
      const now = entry?.currency ?? "";
      return {
        field,
        values: {
          from: text(field, from, String(currency?.from ?? now)),
          to: text(field, to, now),
        },
      };
    });
}
