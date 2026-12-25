"use client";

import { useFormat, useT } from "../../../hooks/i18n";
import type { Entry, EntryInput, Group, MemberId } from "../../../lib/client";
import { categories, common } from "../../../lib/i18n/messages";
import { payersOf, receiverOf } from "./people";
import { messages } from "./messages";

/** What an entry is called and who paid it, in words. */
export function useEntryWords(group: Group) {
  const t = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const format = useFormat();
  const nameOf = (id: MemberId | undefined) =>
    id === group.me
      ? c("you")
      : (group.members.find((member) => member.id === id)?.name ??
        c("someone"));

  /** Who paid: me alone, or a name that may stand for several. */
  const payer = (entry: Pick<EntryInput, "payers">) => {
    const all = payersOf(entry);
    const first = group.me in entry.payers ? group.me : all[0];
    const others = all.filter((id) => id !== first);
    const isMe = first === group.me && others.length === 0;
    const name =
      others.length > 0
        ? t("andMore", { name: nameOf(first), count: others.length })
        : nameOf(first);
    return { isMe, name };
  };
  const waiting = (entry: Entry) => {
    if (entry.confirmed !== false) return null;
    const to = receiverOf(entry);
    return to === group.me
      ? t("waitingForYou")
      : t("waitingFor", { name: nameOf(to) });
  };

  return {
    nameOf,
    payer,
    waiting,
    title(
      entry: Pick<Entry, "kind" | "title" | "category" | "payers"> & {
        shares?: Entry["shares"];
      },
    ): string {
      if (entry.kind !== "payment")
        return entry.title || category(entry.category ?? "other");
      const [from] = payersOf(entry);
      const to = receiverOf({ shares: entry.shares ?? {} });
      if (from === group.me) return t("youPaidTo", { b: nameOf(to) });
      return to === group.me
        ? t("paidYou", { a: nameOf(from) })
        : t("paidTo", { a: nameOf(from), b: nameOf(to) });
    },
    /** "Mira paid" */
    paidBy(entry: Entry): string {
      const { isMe, name } = payer(entry);
      if (entry.kind === "refund")
        return isMe ? t("gotBackByMe") : t("gotBackBy", { name });
      return isMe ? t("paidByMe") : t("paidBy", { name });
    },
    /** "Mira paid €48.60" */
    paid(entry: Entry): string {
      const { isMe, name } = payer(entry);
      const amount = format.money(entry.baseAmount, group.currency);
      if (entry.kind === "refund")
        return isMe
          ? t("youGotBack", { amount })
          : t("gotBack", { name, amount });
      return isMe ? t("youPaid", { amount }) : t("paid", { name, amount });
    },
  };
}
