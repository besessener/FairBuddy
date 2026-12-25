"use client";

import { useState } from "react";

import { AppLink } from "../../components/AppLink";
import { CategoryIcon } from "../../components/CategoryIcon";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { EmptyState } from "../../components/EmptyState";
import { Money } from "../../components/Money";
import { useFormat, useT } from "../../hooks/i18n";
import type { Entry, Group } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { categories, CATEGORY_EMOJI, common } from "../../lib/i18n/messages";
import { type Insights, insights } from "../../lib/insights";
import { groupUrl } from "../../lib/urls";
import { BarChart } from "./BarChart";
import { messages } from "./messages";
import {
  barLength,
  monthRange,
  type Period,
  periodRange,
  PERIODS,
  type Range,
  shareOf,
} from "./period";

const ENOUGH = 3;
const MONTHS = 6;

type Part = { group: Group; found: Insights; range: Range };

function Figures({ group, found }: Part) {
  const t = useT(messages);
  return (
    <dl className="grid grid-cols-1 gap-3 @min-[17.75rem]:grid-cols-2 @min-[36.25rem]:grid-cols-4">
      {(["spent", "share", "paid", "perDay"] as const).map((key) => (
        <div
          key={key}
          className="flex flex-col justify-between rounded-card bg-card p-4 card-lift"
        >
          <dt className="text-small text-muted-foreground">{t(key)}</dt>
          <dd className="mt-1 text-title wrap-anywhere">
            <Money amount={found[key]} currency={group.currency} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Months({ group, found }: Part) {
  const t = useT(messages);
  const format = useFormat();
  const [showsAll, setShowsAll] = useState(false);
  const months = found.months.toReversed();
  const totals = months.map(({ total }) => total);
  const most = months.find(({ total }) => total === Math.max(...totals))!;
  const nameOf = (month: string) => format.date(`${month}-01`, "month");
  const money = (amount: number) => format.money(amount, group.currency);
  const shown = showsAll ? months : months.slice(0, MONTHS);
  return (
    <BarChart
      title={t("byMonth")}
      summary={t("mostMonth", {
        month: nameOf(most.month),
        amount: money(most.total),
      })}
      column={t("byMonth")}
      rows={shown.map(({ month, total }) => ({
        key: month,
        label: nameOf(month),
        href: groupUrl({ g: group.id, ...monthRange(month) }),
        bars: [
          {
            name: t("amount"),
            text: money(total),
            length: barLength(total, totals),
          },
        ],
      }))}
      more={
        months.length > shown.length && (
          <button
            type="button"
            onClick={() => setShowsAll(true)}
            className="min-h-11 rounded-control px-2 text-small font-semibold underline underline-offset-4"
          >
            {t("allMonths", { count: months.length })}
          </button>
        )
      }
    />
  );
}

function Categories({ group, found, range }: Part) {
  const t = useT(messages);
  const c = useT(categories);
  const format = useFormat();
  const [first] = found.categories;
  if (!first) return null;
  const totals = found.categories.map(({ total }) => total);
  const percent = shareOf(first.total, found.spent);
  const category = c(first.category);
  return (
    <BarChart
      title={t("byCategory")}
      summary={
        percent === null
          ? t("mostCategoryPlain", { category })
          : t("mostCategory", { category, percent: String(percent) })
      }
      column={t("category")}
      rows={found.categories.map(({ category, total }) => ({
        key: category,
        label: (
          <>
            <span aria-hidden="true">{CATEGORY_EMOJI[category]} </span>
            {c(category)}
          </>
        ),
        href: groupUrl({ g: group.id, cat: [category], ...range }),
        bars: [
          {
            name: t("amount"),
            text: format.money(total, group.currency),
            length: barLength(total, totals),
          },
        ],
      }))}
    />
  );
}

function People({ group, found, range }: Part) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const [first] = found.people;
  if (!first) return null;
  const money = (amount: number) => format.money(amount, group.currency);
  const amounts = found.people.flatMap(({ paid, share }) => [paid, share]);
  const nameOf = (id: string) =>
    id === group.me
      ? c("you")
      : (group.members.find((member) => member.id === id)?.name ?? "");
  const amount = money(first.paid);
  return (
    <BarChart
      title={t("byPerson")}
      summary={
        first.member === group.me
          ? t("mostPersonMe", { amount })
          : t("mostPerson", { name: nameOf(first.member), amount })
      }
      column={t("person")}
      rows={found.people.map(({ member, paid, share }) => ({
        key: member,
        label: nameOf(member),
        href: groupUrl({ g: group.id, by: member, ...range }),
        bars: [
          {
            name: t("paidBar"),
            text: money(paid),
            length: barLength(paid, amounts),
          },
          {
            name: t("shareBar"),
            text: money(share),
            length: barLength(share, amounts),
          },
        ],
      }))}
    />
  );
}

function Largest({ group, found }: Part) {
  const t = useT(messages);
  const c = useT(categories);
  const format = useFormat();
  if (found.largest.length === 0) return null;
  return (
    <section className="h-full rounded-card bg-card p-4 card-lift">
      <h2 className="text-title">{t("largest")}</h2>
      <ol className="mt-1 divide-y">
        {found.largest.map((entry) => (
          <li key={entry.id}>
            <AppLink
              href={groupUrl({ g: group.id, view: "insights", e: entry.id })}
              overlay="push"
              className="-mx-2 flex min-h-16 items-center gap-3 rounded-control px-2 py-2 hover:bg-muted"
            >
              <span className="flex-none @max-[14rem]:hidden">
                <CategoryIcon category={entry.category} kind={entry.kind} />
              </span>
              <span className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                <span className="min-w-0 flex-[1_1_7rem]">
                  <span className="block text-row wrap-anywhere">
                    {entry.title || c(entry.category ?? "other")}
                  </span>
                  <span className="block text-small text-muted-foreground">
                    {format.date(entry.date)}
                  </span>
                </span>
                <Money
                  amount={entry.baseAmount}
                  currency={group.currency}
                  className="text-row"
                />
              </span>
            </AppLink>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Where the money went. Payments between people never count, money back reduces. */
export function InsightsPanel({
  group,
  entries,
  complete,
}: {
  group: Group;
  entries: Entry[];
  complete: boolean;
}) {
  const t = useT(messages);
  const c = useT(common);
  const [period, setPeriod] = useState<Period>("all");
  const expenses = entries.filter(({ kind }) => kind !== "payment");

  if (complete && expenses.length < ENOUGH) {
    return (
      <EmptyState mark="📊" title={t("emptyTitle")} body={t("emptyBody")}>
        <AppLink
          href={groupUrl({ g: group.id, new: true })}
          overlay="push"
          className="button button-primary"
        >
          {c("addExpense")}
        </AppLink>
      </EmptyState>
    );
  }
  const range = periodRange(period, todayLocal());
  const found = insights(entries, group, range);
  const part = { group, found, range };
  // A single month is what the figures above say already.
  const hasMonths = found.months.length > 1;
  return (
    <div className="@container space-y-3">
      <div className="print:hidden">
        <ChoiceGroup
          legend={t("period")}
          hideLegend
          value={period}
          onChange={(value) => setPeriod(value as Period)}
          options={PERIODS.map((value) => ({ value, label: t(value) }))}
        />
      </div>
      {/* On paper the choice is gone, but it still matters. */}
      <p className="hidden text-row print:block">{t(period)}</p>
      <p role="status" className="text-small text-muted-foreground">
        {!complete && t("loading")}
      </p>
      {found.months.length === 0 ? (
        <EmptyState title={t("nothing")} />
      ) : (
        <>
          <Figures {...part} />
          <div className="grid grid-cols-1 gap-3 @3xl:grid-cols-12">
            {hasMonths && (
              <div className="@3xl:col-span-8">
                <Months {...part} />
              </div>
            )}
            <div className={hasMonths ? "@3xl:col-span-4" : "@3xl:col-span-6"}>
              <Categories {...part} />
            </div>
            <div className="@3xl:col-span-6">
              <People {...part} />
            </div>
            <div className={hasMonths ? "@3xl:col-span-6" : "@3xl:col-span-12"}>
              <Largest {...part} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
