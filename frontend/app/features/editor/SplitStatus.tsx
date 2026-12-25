"use client";

import { useEffect } from "react";

import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Group } from "../../lib/client";
import { exponentOf } from "../../lib/domain/currencies";
import {
  itemsSum,
  participants,
  percentText,
  spreadRest,
} from "../../lib/forms/draft";
import { messages } from "./messages";
import { statusOf } from "./status";
import type { DraftApi } from "./useEntryDraft";

const SAY_AFTER_MS = 600;

/** Said once somebody has stopped typing. */
function useSpoken(text: string): void {
  useEffect(() => {
    const timer = setTimeout(() => announce(text), SAY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [text]);
}

/** "The extra cent goes to Mira this time.", or what everybody pays. */
function useEqualText({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const format = useFormat();
  const { extra, shares } = api.resolved;
  const names = extra.map((id) =>
    id === group.me
      ? t("youExtra")
      : (group.members.find((member) => member.id === id)?.name ?? ""),
  );
  const [each] = Object.values(shares);
  if (each === undefined) return "";
  if (names.length === 0)
    return t("each", { amount: format.money(each, group.currency) });
  const name = format.list(names);
  return exponentOf(group.currency) === 2
    ? t("cent", { name, count: names.length })
    : t("odd", { name, amount: format.money(1, group.currency) });
}

/** Whether it adds up: "Adds up", "€3.20 left", "€1.50 too much". */
export function SplitStatus({
  group,
  api,
  of = "split",
}: {
  group: Group;
  api: DraftApi;
  of?: "split" | "payers";
}) {
  const t = useT(messages);
  const format = useFormat();
  const { draft, resolved } = api;
  const isSplit = of === "split";
  const { word, amount, isPercent } = statusOf(
    isSplit ? draft.split.mode : "exact",
    isSplit ? resolved.left : resolved.payersLeft,
  );
  const equalText = useEqualText({ group, api });
  const isEmpty = isSplit && participants(draft, group).length === 0;
  const isRight = word === "fits" && !isEmpty;
  const hasNoItems =
    isSplit && draft.split.mode === "items" && itemsSum(draft) === 0;
  // Nothing to praise or to warn about.
  const isPlain =
    isRight && ((isSplit && draft.split.mode === "equal") || hasNoItems);
  const text = isEmpty
    ? t("noPeople")
    : word === "fits"
      ? hasNoItems
        ? t("noItems")
        : isPlain
          ? equalText
          : t("fits")
      : t(word, {
          amount: isPercent
            ? t("percentOf", {
                number: percentText(amount, format.separator),
              })
            : format.money(amount, draft.currency),
        });
  useSpoken(text);

  const spread = () =>
    api.set({ split: spreadRest(draft, group, format.separator).split });
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-2">
      <p
        className={`flex items-center gap-2 ${
          isPlain
            ? "text-small text-muted-foreground"
            : `font-semibold ${isRight ? "text-positive" : "text-negative"}`
        }`}
      >
        {!isPlain && <Icon name={isRight ? "check" : "warning"} />}
        {text}
      </p>
      {isSplit && word === "left" && (
        <Button
          variant="quiet"
          onClick={spread}
          className="-mr-3 ml-auto underline decoration-1 underline-offset-4"
        >
          {t("rest")}
        </Button>
      )}
    </div>
  );
}
