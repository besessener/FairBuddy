import type {
  DefaultSplit,
  EntryInput,
  MemberId,
  PerMember,
  Split,
} from "../client";

function renameKeys<V>(
  values: PerMember<V>,
  rename: (id: MemberId) => MemberId,
): PerMember<V> {
  return Object.fromEntries(
    Object.entries(values).map(([id, value]) => [rename(id), value]),
  );
}

export function renameSplit<S extends Split | DefaultSplit>(
  split: S,
  rename: (id: MemberId) => MemberId,
): S {
  return {
    ...split,
    ...("members" in split && { members: split.members.map(rename) }),
    ...("values" in split && { values: renameKeys(split.values, rename) }),
    ...("items" in split && {
      items: split.items.map((item) => ({
        ...item,
        units: renameKeys(item.units, rename),
      })),
    }),
  };
}

/** Everybody under another id in what an expense, a payment or the template of a rule says about people. */
export function renameNames<E extends Pick<EntryInput, "payers" | "split">>(
  entry: E,
  rename: (id: MemberId) => MemberId,
): E {
  return {
    ...entry,
    payers: renameKeys(entry.payers, rename),
    split: renameSplit(entry.split, rename),
  };
}
