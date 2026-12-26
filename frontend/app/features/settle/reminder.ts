import type {
  BankDetails,
  Group,
  Member,
  Minor,
  Transfer,
} from "../../lib/client";
import { type Language, translator } from "../../lib/i18n/core";
import type { Format } from "../../lib/i18n/format";
import { paypalUrl } from "../../lib/payments/paypal";
import { texts } from "./messages";
import { spacedIban } from "./settle";

export const TONES = ["friendly", "short", "funny"] as const;
export type Tone = (typeof TONES)[number];

const nameOf = (group: Group, id: string) =>
  group.members.find((member) => member.id === id)?.name ?? "";

export function reminderText(options: {
  group: Group;
  member: Pick<Member, "name">;
  amount: Minor;
  tone: Tone;
  language: Language;
  /** In the same language. */
  money: Format["money"];
  /** My PayPal name and my account, as far as they should be in the text. */
  paypal: string | null;
  bank: Pick<BankDetails, "name" | "iban"> | null;
}): string {
  const { group, member, amount, tone, language, money, paypal, bank } =
    options;
  const t = translator(texts, language);
  const link = paypal && paypalUrl(paypal, amount, group.currency);
  return [
    t(tone, {
      name: member.name,
      group: group.name,
      amount: money(amount, group.currency),
    }),
    link && (tone === "friendly" ? t("payHere", { link }) : link),
    bank && t("iban", { iban: spacedIban(bank.iban), name: bank.name }),
    tone === "friendly" && t("thanks", { me: nameOf(group, group.me) }),
  ]
    .filter(Boolean)
    .join("\n");
}

/** Everything that is still open in the group, one payment per line. */
export function summaryText(
  group: Group,
  transfers: readonly Transfer[],
  language: Language,
  money: Format["money"],
): string {
  const t = translator(texts, language);
  if (transfers.length === 0) return t("settled", { group: group.name });
  return [
    t("open", { group: group.name }),
    ...transfers.map(
      ({ from, to, amount }) =>
        `• ${t("pays", {
          a: nameOf(group, from),
          b: nameOf(group, to),
          amount: money(amount, group.currency),
        })}`,
    ),
  ].join("\n");
}
