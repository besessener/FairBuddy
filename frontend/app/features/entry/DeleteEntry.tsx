"use client";

import { useEffect, useEffectEvent, useRef } from "react";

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
  // A list that sleeps behind something runs its effects again when it wakes up. By then the entry may be back.
  const isAsked = useRef(false);
  const ask = useEffectEvent(() => {
    if (isAsked.current) return;
    isAsked.current = true;
    remove(entry);
  });
  useEffect(() => ask(), []);
  return dialog;
}
