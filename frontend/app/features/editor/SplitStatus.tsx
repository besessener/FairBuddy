"use client";

import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { exponentOf } from "../../lib/domain/currencies";
import {
  hasReceipt,
  hasTooManyItems,
  itemsSum,
  participants,
  percentText,
  spreadRest,
} from "../../lib/forms/draft";
import { messages } from "./messages";
import { statusOf } from "./status";
import type { DraftApi } from "./useEntryDraft";
import { useSpoken } from "./useSpoken";

/** "One cent more this time: Mira.", or what everybody pays. */
function useEqualText(group: Group, { resolved }: DraftApi): string {
  const t = useT(messages);
  const format = useFormat();
  const { extra, shares } = resolved;
  const names = extra
    .filter((id) => id !== group.me)
    .map((id) => group.members.find((member) => member.id === id)?.name ?? "");
  if (extra.includes(group.me)) names.push(t("youExtra"));
  const [each] = Object.values(shares);
  if (each === undefined) return "";
  if (names.length === 0)
    return t("each", { amount: format.money(each, group.currency) });
  const name = format.list(names);
  return exponentOf(group.currency) === 2
    ? t("cent", { name })
    : t("odd", { name, amount: format.money(1, group.currency) });
}

type Part = "split" | "payers";
export const statusId = (of: Part) => `${of}-status`;

/** Whether it adds up, in words. `plain`: nothing to praise or to warn about. */
export function useStatus(
  group: Group,
  api: DraftApi,
  of: Part,
): {
  text: string;
  tone: "plain" | "right" | "wrong";
  isOpen: boolean;
  /** It says all by itself, not only how much is missing. */
  isSentence?: boolean;
} {
  const t = useT(messages);
  const format = useFormat();
  const { draft, resolved } = api;
  const { mode } = draft.split;
  const isSplit = of === "split";
  const { word, amount, isPercent } = statusOf(
    isSplit ? mode : "exact",
    isSplit ? resolved.left : resolved.payersLeft,
  );
  const equalText = useEqualText(group, api);
  const isItems = isSplit && mode === "items";
  const missing = (text: string) =>
    ({ text, tone: "wrong", isOpen: true, isSentence: true }) as const;
  // What cannot be read counts as nothing, so the rest may well add up.
  if (resolved.problems.some((it) => it.field === of && it.code === "format"))
    return missing(
      t(
        !isItems
          ? "partUnreadable"
          : hasReceipt(draft.split)
            ? "pasteOpen"
            : "itemUnpriced",
      ),
    );
  if (isSplit && participants(draft, group).length === 0)
    return missing(t("noPeople"));
  if (word !== "fits") {
    const text = t(word, {
      amount: isPercent
        ? t("percentOf", { number: percentText(amount, format.separator) })
        : format.money(amount, draft.currency),
    });
    return { text, tone: "wrong", isOpen: true };
  }
  const known = { isOpen: false };
  if (isSplit && mode === "equal")
    return { ...known, text: equalText, tone: "plain" };
  if (isItems) {
    const sum = itemsSum(draft);
    if (sum === 0) return missing(t("noItems"));
    if (hasTooManyItems(draft, resolved.amount)) {
      const text = t("itemsOver", {
        items: format.money(sum, draft.currency),
        total: format.money(resolved.amount!, draft.currency),
      });
      return { ...known, text, tone: "wrong" };
    }
  }
  return { ...known, text: t("fits"), tone: "right" };
}

const LOOKS = {
  plain: "text-meta text-muted",
  right: "font-medium text-plus",
  wrong: "font-medium",
};

/** Whether it adds up: "Adds up", "€3.20 left", "€1.50 too much". */
export function SplitStatus({
  group,
  api,
  of = "split",
}: {
  group: Group;
  api: DraftApi;
  of?: Part;
}) {
  const t = useT(messages);
  const { separator } = useFormat();
  const { draft, resolved } = api;
  const { text, tone } = useStatus(group, api, of);
  useSpoken(text);

  const spread = () =>
    api.set({ split: spreadRest(draft, group, separator).split });
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-2 py-1">
      <p id={statusId(of)} className={`flex items-center gap-2 ${LOOKS[tone]}`}>
        {tone !== "plain" && (
          <Icon name={tone === "right" ? "check" : "warning"} />
        )}
        {text}
      </p>
      {of === "split" && resolved.left > 0 && (
        <Button onClick={spread} className="ml-auto">
          {t("rest")}
        </Button>
      )}
    </div>
  );
}
