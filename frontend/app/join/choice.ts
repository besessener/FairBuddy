import type { InviteDetails, MemberId } from "../lib/client";
import { foldName } from "../lib/domain/text";

/** The place of somebody who is not in the group yet. */
export const NEW = "new";
export type Choice = MemberId | typeof NEW;

/**
 * Who somebody probably is: the spot in the link, else the only one with their name. Without open spots
 * everybody is new. Null: only they know.
 */
export function likelyChoice(
  spots: InviteDetails["spots"],
  linked: MemberId | null,
  name: string | undefined,
): Choice | null {
  if (spots.length === 0) return NEW;
  if (spots.some(({ id }) => id === linked)) return linked;
  const [same, ...more] = spots.filter(
    (spot) => name !== undefined && foldName(spot.name) === foldName(name),
  );
  return same && more.length === 0 ? same.id : null;
}
