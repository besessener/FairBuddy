"use client";

import { useState } from "react";

import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { TextField } from "../../components/TextField";
import { useHeldGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useIsTouch } from "../../hooks/media";
import type { CurrencyCode, Group } from "../../lib/client";
import { CURRENCIES } from "../../lib/domain/currencies";
import {
  COMMON_CURRENCIES,
  findCurrencies,
  recentCurrencies,
} from "./amountText";
import { messages } from "./messages";
import { RateLine } from "./RateLine";
import type { DraftApi } from "./useEntryDraft";

/** What a foreign amount comes to, and a field for what the bank made of it. */
export function RateFields({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const format = useFormat();
  const { rate } = api.draft;
  const isByHand = rate.by === "hand";
  return (
    <div className="space-y-3">
      <RateLine group={group} api={api} />
      {api.rateStatus === "old" && rate.by === "service" && (
        <p className="text-small text-muted-foreground">
          {t("rateOld", { date: format.date(rate.date, "long") })}
        </p>
      )}
      <TextField
        label={`${t("bankAmount")} (${group.currency})`}
        name="rate"
        inputMode="decimal"
        autoComplete="off"
        value={isByHand ? rate.base : ""}
        placeholder={format.plain(api.resolved.baseAmount ?? 0, group.currency)}
        error={
          api.problem?.field === "rate"
            ? (api.problemText ?? undefined)
            : undefined
        }
        onChange={(base) =>
          api.set({ rate: base ? { by: "hand", base } : { by: "none" } })
        }
      />
      {isByHand && (
        <Button
          variant="quiet"
          onClick={() => api.set({ rate: { by: "none" } })}
          className="-ml-3 underline decoration-1 underline-offset-4"
        >
          {t("useRate")}
        </Button>
      )}
    </div>
  );
}

/** Main currency, the ones used here, then all of them; and the rate of a foreign one. */
export function CurrencyRows({
  group,
  api,
  hasRate = true,
  onDone,
}: {
  group: Group;
  api: DraftApi;
  hasRate?: boolean;
  onDone?: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const isTouch = useIsTouch();
  const [search, setSearch] = useState("");
  const main = group.currency;
  const { entries } = useHeldGroup(group.id);
  const near = [main, ...recentCurrencies(entries, main)];
  const found = findCurrencies(CURRENCIES, search, format.currencyName);
  const common = COMMON_CURRENCIES.filter(
    (currency) => !near.includes(currency),
  );
  const above = [...near, ...common];
  const sections = search
    ? [{ title: null, list: found }]
    : [
        { title: t("currencyRecent"), list: near },
        { title: t("currencyCommon"), list: common },
        {
          title: t("currencyAll"),
          list: CURRENCIES.filter((currency) => !above.includes(currency)),
        },
      ];

  const pick = (currency: CurrencyCode) => {
    if (currency !== api.draft.currency) api.set({ currency });
    onDone?.();
  };

  return (
    <div>
      {hasRate && api.draft.currency !== main && (
        <div className="mb-4 border-b pb-4">
          <RateFields group={group} api={api} />
        </div>
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (search && found[0]) pick(found[0]);
        }}
      >
        <TextField
          label={t("searchCurrency")}
          hideLabel
          name="currency"
          type="search"
          autoComplete="off"
          placeholder={t("searchCurrency")}
          value={search}
          onChange={setSearch}
        />
      </form>
      {sections.map(({ title, list }) => (
        <section key={title} className="mt-4">
          {title && (
            <h3 className="text-label text-muted-foreground">{title}</h3>
          )}
          <ul className="divide-y">
            {list.map((currency) => {
              const isCurrent = currency === api.draft.currency;
              return (
                <li key={currency} className="[content-visibility:auto]">
                  <button
                    type="button"
                    aria-pressed={isCurrent}
                    data-focus-first={(isTouch && isCurrent) || undefined}
                    onClick={() => pick(currency)}
                    className="flex min-h-12 w-full items-center gap-3 text-left focus-visible:-outline-offset-2"
                  >
                    <span className="w-12 text-row">{currency}</span>
                    <span className="min-w-0 flex-1">
                      {format.currencyName(currency)}
                    </span>
                    {isCurrent && <Icon name="check" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {found.length === 0 && (
        <p className="py-6 text-center text-muted-foreground">
          {t("noCurrency")}
        </p>
      )}
    </div>
  );
}
