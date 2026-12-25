import type { Category, EntryKind } from "../lib/client";
import { CATEGORY_EMOJI } from "../lib/i18n/messages";
import { Icon } from "./Icon";

/** What sort of entry it is, free on the page. A tag stands for "other" and for none at all. */
export function CategoryIcon({
  category,
  kind,
}: {
  category: Category | null;
  kind: EntryKind;
}) {
  return (
    <span
      aria-hidden="true"
      className="grid size-7 flex-none place-items-center text-[1.375rem] leading-none"
    >
      {kind === "payment" ? (
        <Icon name="transfer" />
      ) : kind === "refund" ? (
        <Icon name="refund" />
      ) : category && category !== "other" ? (
        CATEGORY_EMOJI[category]
      ) : (
        <Icon name="tag" />
      )}
    </span>
  );
}
