"use client";

import { useEffect, useEffectEvent } from "react";

import type { Entry, Group } from "../../lib/client";
import { useDeleteEntry } from "./useDeleteEntry";

/** Deletes as soon as it is there, for lists that load this only when it is needed. Mounted once per entry. */
export function DeleteEntry({
  group,
  entry,
  onDeleted,
}: {
  group: Group;
  entry: Entry;
  onDeleted?: () => void;
}) {
  const { remove, dialog } = useDeleteEntry(group, onDeleted);
  const ask = useEffectEvent(() => remove(entry));
  useEffect(() => ask(), []);
  return dialog;
}
