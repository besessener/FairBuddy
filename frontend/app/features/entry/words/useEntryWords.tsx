"use client";

import { useFormat, useT } from "../../../hooks/i18n";
import type { Entry, EntryInput, Group, MemberId } from "../../../lib/client";
import { categories, common } from "../../../lib/i18n/messages";
import { payersOf, receiverOf, whoPaid } from "./people";
import { messages } from "./messages";

/** What an entry is called and who paid it, in words. */
export function useEntryWords(group: Pick<Group, "me" | "members">) {
  const t = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const format = useFormat();
  const nameOf = (id: MemberId | undefined) =>
    id === group.me
      ? c("you")
      : (group.members.find((member) => member.id === id)?.name ??
        c("someone"));

  const payer = (entry: Pick<EntryInput, "payers">) => {
    const { who, first, others } = whoPaid(entry, group.me);
    const name =
      others > 0
        ? t("andMore", { name: nameOf(first), count: others })
        : nameOf(first);
    return { who, name };
  };
  const waiting = (entry: Entry) => {
    if (entry.confirmed !== false) return null;
    const to = receiverOf(entry);
    return to === group.me
      ? t("waitingForYou")
      : t("waitingFor", { name: nameOf(to) });
  };

  const title = (
    entry: Pick<Entry, "kind" | "title" | "category" | "payers"> & {
      shares?: Entry["shares"];
    },
  ): string => {
    if (entry.kind !== "payment")
      return entry.title || category(entry.category ?? "other");
    const [from] = payersOf(entry);
    const to = receiverOf({ shares: entry.shares ?? {} });
    if (from === group.me) return t("paidToByMe", { b: nameOf(to) });
    return to === group.me
      ? t("paidToMe", { a: nameOf(from) })
      : t("paidTo", { a: nameOf(from), b: nameOf(to) });
  };

  return {
    nameOf,
    payer,
    waiting,
    title,
    deleted: (entry: Entry) => t("deleted", { title: title(entry) }),
    /** "Mira paid" */
    paidBy(entry: Entry): string {
      const { who, name } = payer(entry);
      const isRefund = entry.kind === "refund";
      return t(`${isRefund ? "gotBackBy" : "paidBy"}${who}`, { name });
    },
    /** "Mira paid €48.60", in the currency it was paid in. */
    paid(entry: Entry): string {
      const { who, name } = payer(entry);
      const amount = format.money(entry.amount, entry.currency);
      const isRefund = entry.kind === "refund";
      return t(`${isRefund ? "gotBack" : "paid"}${who}`, { name, amount });
    },
  };
}
