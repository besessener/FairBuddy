import type { MemberId } from "../lib/client";

type Taker = (member: MemberId) => void;
let taker: Taker | undefined;

/** "Who pays next" beside an open editor: the address alone would only count for one that is about to open. */
export function givePayer(member: MemberId): void {
  taker?.(member);
}

export function takePayer(next: Taker): () => void {
  taker = next;
  return () => {
    if (taker === next) taker = undefined;
  };
}
