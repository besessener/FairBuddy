"use client";

import { Icon } from "../../components/Icon";
import { Spinner } from "../../components/Spinner";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";

/** What a foreign amount comes to. A tap leads to typing what the bank charged. */
export function RateLine({
  group,
  api,
  onOpen,
}: {
  group: Group;
  api: DraftApi;
  /** Without it, the line is only text. */
  onOpen?: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const { draft, resolved, rateStatus } = api;
  const { amount, baseAmount } = resolved;
  if (draft.currency === group.currency) return null;

  const { rate } = draft;
  const text = () => {
    if (rateStatus === "loading") return t("rateLoading");
    if (rate.by === "none") return t("rateFailed");
    if (amount === null) return t("rateNone");
    const foreign = format.money(amount, draft.currency);
    if (baseAmount === null) return t("noRate");
    const main = format.money(baseAmount, group.currency);
    return rate.by === "service"
      ? t("rate", { foreign, main, date: format.date(rate.date, "day") })
      : `${foreign} = ${main}`;
  };
  const isMissing =
    rateStatus !== "loading" && (rate.by === "none" || baseAmount === null);
  const content = (
    <>
      {rateStatus === "loading" && <Spinner />}
      {isMissing && amount !== null && <Icon name="warning" size={16} />}
      <span>{text()}</span>
      {onOpen && <Icon name="edit" size={16} />}
    </>
  );
  const look = `inline-flex items-center gap-1.5 text-small ${
    isMissing && amount !== null
      ? "font-medium text-negative"
      : "text-muted-foreground"
  }`;
  return onOpen ? (
    <button
      type="button"
      data-field="rate"
      onClick={onOpen}
      className={`${look} relative min-h-6 rounded-control px-2 text-left after:absolute after:inset-x-0 after:-inset-y-2.5`}
    >
      {content}
    </button>
  ) : (
    <p className={look}>{content}</p>
  );
}
