import type { Category, EntryKind } from "../lib/client";
import { CATEGORY_EMOJI } from "../lib/i18n/messages";
import { Icon } from "./Icon";

const SIZES = {
  28: "size-7 text-[1rem]",
  40: "size-10 text-[1.25rem]",
};

/** What sort of entry it is. A tag stands for "other" and for none at all. */
export function CategoryIcon({
  category,
  kind,
  size = 40,
}: {
  category: Category | null;
  kind: EntryKind;
  size?: keyof typeof SIZES;
}) {
  const iconSize = size === 40 ? 20 : 16;
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center rounded-control bg-muted leading-none ${SIZES[size]}`}
    >
      {kind === "payment" ? (
        <Icon name="transfer" size={iconSize} />
      ) : kind === "refund" ? (
        <Icon name="refund" size={iconSize} />
      ) : category && category !== "other" ? (
        CATEGORY_EMOJI[category]
      ) : (
        <span className="text-muted-foreground">
          <Icon name="tag" size={iconSize} />
        </span>
      )}
    </span>
  );
}
