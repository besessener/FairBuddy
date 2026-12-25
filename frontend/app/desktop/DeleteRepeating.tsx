"use client";

import { useEffect, useEffectEvent } from "react";

import { useDeleteEntry } from "../features/entry/useDeleteEntry";
import type { Entry, Group } from "../lib/client";

/** Asks whether the rest of the series goes too. Mounted once per question. */
export function DeleteRepeating({
  group,
  entry,
  onDeleted,
}: {
  group: Group;
  entry: Entry;
  onDeleted: () => void;
}) {
  const { remove, dialog } = useDeleteEntry(group, onDeleted);
  const ask = useEffectEvent(() => remove(entry));
  useEffect(() => ask(), []);
  return dialog;
}
