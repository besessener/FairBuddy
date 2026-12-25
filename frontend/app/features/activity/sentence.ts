import type { Activity, Group } from "../../lib/client";
import type { messages } from "./messages";

type Key = keyof typeof messages.en;

/** Which text tells it, and whose names go into it. */
export interface Sentence {
  key: Key;
  actor: string;
  /** Title of the entry or rule. Empty: its category says what it was. */
  title: string;
  member: string;
  from: string;
  to: string;
  count: number;
}

/** Payments have texts of their own for these. */
const OF_PAYMENTS = /^entry\.(created|deleted|restored)$/;

/** The key of a type is its name in one word. */
function baseOf({ type, entry, actor, member }: Activity): string {
  if (type === "entry.created" && !actor) return "entryAutomatic";
  if (type === "member.renamed" && member?.id === actor?.id) {
    return "memberRenamedSelf";
  }
  const told =
    entry?.kind === "payment" && OF_PAYMENTS.test(type)
      ? type.replace("entry", "payment")
      : type;
  return told.replace(/\.(.)/, (_, first: string) => first.toUpperCase());
}

/** Has no form for "You": nobody did it, or it cannot be me. */
const WITHOUT_ME = new Set(["entryAutomatic", "rulePaused"]);

export function sentenceOf(activity: Activity, group: Group): Sentence {
  const { actor, entry, rule, member, changes, count } = activity;
  const base = baseOf(activity);
  const isMe = (person: { id: string } | null) => person?.id === group.me;
  const name = changes.find(({ field }) => field === "name");
  const words = {
    actor: actor?.name ?? "",
    title: entry?.title || rule?.title || "",
    member: member?.name ?? "",
    from: String(name?.from ?? ""),
    to: String(name?.to ?? ""),
    count: count ?? 0,
  };
  // Who joins or leaves is told about the place in the group, not about who did it.
  if (base === "memberAdded" && isMe(member) && !isMe(actor)) {
    return { ...words, key: "memberAddedMe" };
  }
  const isMine = isMe(actor) && !WITHOUT_ME.has(base);
  return { ...words, key: (isMine ? `${base}ByMe` : base) as Key };
}
