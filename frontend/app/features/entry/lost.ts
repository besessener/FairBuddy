import type { QueueItem } from "../../hooks/data";
import type { AppState } from "../../lib/client";

/**
 * Refused changes of a group that is gone, or that I am no longer in: only the start page can show them. They stay in
 * the queue, because the group can come back.
 */
export function lostItems(
  queue: QueueItem[],
  groups: AppState["groups"],
): QueueItem[] {
  return queue.filter(
    ({ state, groupId }) =>
      state === "failed" && groupId !== null && !(groupId in groups),
  );
}
