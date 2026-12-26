import type { Entry } from "../../lib/client";
import type { GroupUrl } from "../../lib/urls";

/** Whether the entry that an address wants to change, or to copy, is there. */
export function sourceOf(
  { e, edit, copy }: Pick<GroupUrl, "e" | "edit" | "copy">,
  entries: readonly Entry[],
  complete: boolean,
): "loading" | "gone" | "ready" {
  const id = edit ? e : copy;
  // A payment has a form of its own.
  const isThere = entries.some(
    (entry) => entry.id === id && entry.kind !== "payment",
  );
  if (!id || isThere) return "ready";
  if (!complete) return "loading";
  // Without its model a copy starts empty.
  return edit ? "gone" : "ready";
}
