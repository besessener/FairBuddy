"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";

import { AppLink } from "../../components/AppLink";
import { Button } from "../../components/Button";
import { CategoryIcon } from "../../components/CategoryIcon";
import { EmptyState } from "../../components/EmptyState";
import { ErrorBlock } from "../../components/ErrorBlock";
import { Menu } from "../../components/Menu";
import { Money } from "../../components/Money";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useResource } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useSend } from "../../hooks/send";
import type { Group, Rule } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { groupUrl } from "../../lib/urls";
import { messages } from "./messages";
import { bringBack, canComeBack, sortRules, updateOf } from "./schedule";
import { useWords } from "./words";

const RuleDialog = dynamic(
  () => import("./RuleDialog").then((module) => module.RuleDialog),
  { ssr: false },
);
const ConfirmDialog = dynamic(
  () =>
    import("../../components/ConfirmDialog").then(
      (module) => module.ConfirmDialog,
    ),
  { ssr: false },
);

function Row({
  group,
  rule,
  onRemoved,
}: {
  group: Group;
  rule: Rule;
  onRemoved: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const words = useWords();
  const { send, isBusy } = useSend(group.id);
  const [open, setOpen] = useState<"edit" | "remove" | null>(null);
  const { status, reason, template, next } = rule;
  const title = words.title(rule);
  const isPaused = status === "paused";

  // Takes the version it finds: the change to undo has raised it.
  const setStatus = (to: "active" | "paused") =>
    send(async (client) => {
      const rules = await client.listRules(group.id);
      const current = rules.find(({ id }) => id === rule.id) ?? rule;
      return client.updateRule(
        group.id,
        rule.id,
        updateOf(current, { status: to }),
      );
    });
  const toggle = async () => {
    const [to, back] = isPaused
      ? (["active", "paused"] as const)
      : (["paused", "active"] as const);
    if (!(await setStatus(to))) return;
    showToast({
      text: t(isPaused ? "resumedToast" : "pausedToast", { title }),
      undo: () => void setStatus(back),
    });
  };
  const remove = async () => {
    const isGone = await send((client) =>
      client.deleteRule(group.id, rule.id, rule.version),
    );
    setOpen(null);
    if (!isGone) return;
    onRemoved();
    showToast({
      text: t("removedToast", { title }),
      undo: canComeBack(rule, group)
        ? () => void send((client) => bringBack(client, group.id, rule))
        : undefined,
    });
  };

  return (
    <li className="py-3" aria-busy={isBusy || undefined}>
      <div className="flex items-start gap-3">
        <span className="flex-none @max-[12rem]:hidden">
          <CategoryIcon category={template.category} kind="expense" />
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
          <div className="min-w-0 flex-[1_1_8rem]">
            <h2 className="text-row wrap-anywhere">{title}</h2>
            <p className="text-small text-muted-foreground">
              {words.schedule(rule)}
            </p>
            <p className="text-small">
              {status === "active" && next
                ? t("next", { date: format.date(next) })
                : t(isPaused ? "paused" : "ended")}
            </p>
          </div>
          <Money
            amount={template.amount}
            currency={group.currency}
            className={`text-row ${status === "active" ? "" : "text-muted-foreground"}`}
          />
        </div>
        <div className="-mt-1 -mr-3">
          <Menu
            label={t("more", { title })}
            items={[
              ...(status !== "ended" && !reason
                ? [
                    {
                      label: t(isPaused ? "resume" : "pause"),
                      icon: "repeat" as const,
                      onSelect: () => void toggle(),
                    },
                  ]
                : []),
              {
                label: t("edit"),
                icon: "edit",
                onSelect: () => setOpen("edit"),
              },
              {
                label: t("remove"),
                icon: "trash",
                danger: true,
                onSelect: () =>
                  canComeBack(rule, group) ? void remove() : setOpen("remove"),
              },
            ]}
          />
        </div>
      </div>
      {isPaused && reason && (
        <div className="mt-2 ml-13 @max-[12rem]:ml-0 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-0 flex-[1_1_10rem] text-body">
            {t(reason === "payer_left" ? "payerLeft" : "nobodyLeft", {
              title,
            })}
          </p>
          <Button className="min-h-11 px-4" onClick={() => setOpen("edit")}>
            {t("choosePayer")}
          </Button>
        </div>
      )}
      {open === "edit" && (
        <RuleDialog group={group} rule={rule} onClose={() => setOpen(null)} />
      )}
      {open === "remove" && (
        <ConfirmDialog
          title={t("removeTitle", { title })}
          body={t("removeBody")}
          confirm={t("remove")}
          busy={isBusy}
          onConfirm={() => void remove()}
          onClose={() => setOpen(null)}
        />
      )}
    </li>
  );
}

function Rules({ group, onRemoved }: { group: Group; onRemoved: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  const { status, data, reload } = useResource(
    `rules:${group.id}`,
    (client, signal) => client.listRules(group.id, signal),
  );
  if (!data) {
    if (status === "failed") {
      return <ErrorBlock title={c("loadFailed")} onRetry={reload} />;
    }
    return (
      <div className="rounded-card bg-card px-4 card-lift">
        <SkeletonRows rows={2} />
      </div>
    );
  }
  if (data.length === 0) {
    return (
      <EmptyState mark="🔁" title={t("emptyTitle")} body={t("emptyBody")}>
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
  return (
    <ul className="@container divide-y rounded-card bg-card px-4 card-lift">
      {sortRules(data).map((rule) => (
        <Row key={rule.id} group={group} rule={rule} onRemoved={onRemoved} />
      ))}
    </ul>
  );
}

/** What is added by itself: rent, internet, a shared subscription. */
export function RecurringPanel({ group }: { group: Group }) {
  const panel = useRef<HTMLDivElement>(null);
  return (
    // Takes the focus of a row that is gone.
    <div ref={panel} tabIndex={-1} className="outline-none">
      <Rules group={group} onRemoved={() => panel.current?.focus()} />
    </div>
  );
}
