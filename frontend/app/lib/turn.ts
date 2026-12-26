import type { Entry, Group, MemberId } from "./client";
import { byAscii } from "./domain/ids";

const EXPENSES_NEEDED = 3;

/** Who should pay next: the lowest balance below 0. Between equal ones, the person who has not paid for longest. */
export function whoseTurn(group: Group, entries: Entry[]): MemberId | null {
  const expenses = entries.filter((entry) => entry.kind === "expense");
  if (expenses.length < EXPENSES_NEEDED) return null;
  const lastPaid = (id: MemberId) =>
    expenses.reduce(
      (last, entry) =>
        id in entry.payers && entry.date > last ? entry.date : last,
      "",
    );
  const [next] = group.members
    .filter((member) => !member.archived && member.balance < 0)
    .sort(
      (a, b) =>
        a.balance - b.balance || byAscii(lastPaid(a.id), lastPaid(b.id)),
    );
  return next?.id ?? null;
}
