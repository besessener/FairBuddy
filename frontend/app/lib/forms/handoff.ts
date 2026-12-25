import type { EntryId, GroupId } from "../client";
import type { Draft } from "./draft";

/**
 * What the editor starts with when it is opened for a group or an entry by something else than the
 * address: a dropped picture, a typed line, an older version, or the draft of another group.
 */
let waiting: { key: GroupId | EntryId; preset: Partial<Draft> } | null = null;

export function handOver(key: GroupId | EntryId, preset: Partial<Draft>): void {
  waiting = { key, preset };
}

export function handedOver(key: GroupId | EntryId): Partial<Draft> | undefined {
  return waiting?.key === key ? waiting.preset : undefined;
}

/** The editor has it now. */
export function clearHandover(): void {
  waiting = null;
}
