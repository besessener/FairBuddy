import type { Activity, Group } from "../../lib/client";
import { messages } from "./messages";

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
  /** The two sides of a payment. */
  payer: string;
  payee: string;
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
  const key = told.replace(/\.(.)/, (_, first: string) => first.toUpperCase());
  if (key in messages.en) return key;
  // Recorded by a newer version of the app: this page can be days old.
  return actor ? "somethingChanged" : "somethingHappened";
}

/** Who paid whom, which old records do not say. Null: there is only a sentence about "a payment". */
function paymentKey(
  { type, actor, entry, changes }: Activity,
  me: string,
): Key | null {
  const { payer, payee } = entry ?? {};
  if (!payer || !payee) return null;
  const fromMe = payer.id === me;
  const toMe = payee.id === me;
  const byMe = actor?.id === me;
  if (type === "entry.created") {
    // Whoever took part says it about themselves; anybody else has only written it down.
    const isTold = actor?.id !== payer.id && actor?.id !== payee.id;
    if (!isTold) return fromMe ? "paidByMe" : toMe ? "paidToMe" : "paid";
    if (byMe) return "toldByMe";
    return fromMe ? "toldOfMe" : toMe ? "toldToMe" : "told";
  }
  const base =
    type === "entry.confirmed"
      ? "paymentConfirmed"
      : type === "entry.deleted" &&
          changes.some(({ field }) => field === "confirmed")
        ? "denied"
        : null;
  if (!base) return null;
  return byMe ? `${base}ByMe` : fromMe ? `${base}OfMe` : base;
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
    payer: entry?.payer?.name ?? "",
    payee: entry?.payee?.name ?? "",
    count: count ?? 0,
  };
  const payment = paymentKey(activity, group.me);
  if (payment) return { ...words, key: payment };
  // Who joins or leaves is told about the place in the group, not about who did it.
  if (base === "memberAdded" && isMe(member) && !isMe(actor)) {
    return { ...words, key: "memberAddedMe" };
  }
  const isMine = isMe(actor) && !WITHOUT_ME.has(base);
  return { ...words, key: (isMine ? `${base}ByMe` : base) as Key };
}

/** Whose picture stands next to the sentence: whoever it begins with. */
export function subjectOf(activity: Activity, group: Group): Activity["actor"] {
  const { key } = sentenceOf(activity, group);
  const isAboutPayer = ["paid", "paidByMe", "paidToMe"].includes(key);
  return isAboutPayer ? activity.entry!.payer : activity.actor;
}
