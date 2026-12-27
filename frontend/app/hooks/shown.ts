import { useState } from "react";

import type { Group } from "../lib/client";

/** Every change of an entry moves balances, and no row shows those. */
const shownOf = ({ id, me, currency, members }: Group) =>
  JSON.stringify([id, me, currency, members], (key, value: unknown) =>
    key === "balance" ? 0 : value,
  );

/**
 * The group as the rows of a list show it: the same object until that changes. So only the rows render that have
 * changed themselves, and not hundreds of others with them. Its balances may be old.
 */
export function useShown(group: Group): Group {
  const [shown, setShown] = useState(group);
  const isSame = shownOf(shown) === shownOf(group);
  if (!isSame) setShown(group);
  return isSame ? shown : group;
}
