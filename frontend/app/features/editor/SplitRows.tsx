"use client";

import dynamic from "next/dynamic";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { CheckRow } from "../../components/CheckRow";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { Icon } from "../../components/Icon";
import { Money } from "../../components/Money";
import { SkeletonRows } from "../../components/SkeletonRows";
import { Stepper } from "../../components/Stepper";
import { useSync } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group, Member, SplitMode } from "../../lib/client";
import {
  asDefault,
  hasTooManyItems,
  peopleOf,
  percentText,
  withPart,
} from "../../lib/forms/draft";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { PartField } from "./PartField";
import { SplitStatus, statusId } from "./SplitStatus";
import type { DraftApi } from "./useEntryDraft";

const SplitItems = dynamic(
  () => import("./SplitItems").then((module) => module.SplitItems),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);

const MODES = ["equal", "shares", "exact", "percent", "items"] as const;

interface Props {
  group: Group;
  api: DraftApi;
}

function PersonRow({
  group,
  api,
  member,
  isFirst,
}: Props & { member: Member; isFirst: boolean }) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const { draft, resolved } = api;
  const { split } = draft;
  const { id } = member;
  const name = id === group.me ? c("you") : member.name;
  const share = resolved.shares[id] ?? 0;
  const hasShare = resolved.baseAmount !== null && resolved.left === 0;
  const amount = hasShare && (
    <Money amount={share} currency={group.currency} className="text-row" />
  );
  const field = isFirst ? "split" : undefined;

  if (split.mode === "equal") {
    const isIn = split.members.includes(id);
    return (
      <label className="flex min-h-14 cursor-pointer select-none items-center gap-3">
        <input
          type="checkbox"
          data-field={field}
          checked={isIn}
          onChange={() => api.toggle(id)}
          className="check"
        />
        <Avatar {...member} />
        <span
          className={`min-w-0 flex-1 text-body font-medium ${isIn ? "" : "text-muted-foreground"}`}
        >
          {name}
        </span>
        {isIn && amount}
      </label>
    );
  }

  if (split.mode === "shares") {
    return (
      <div className="flex min-h-14 items-center gap-3 py-1">
        <Avatar {...member} />
        <span className="min-w-0 flex-1 text-body font-medium">
          {name}
          <span className="block text-small font-normal text-muted-foreground tabular-nums">
            {hasShare ? format.money(share, group.currency) : "\u00a0"}
          </span>
        </span>
        <Stepper
          label={t("sharesFor", { name })}
          value={split.shares[id] ?? 0}
          onChange={(count) =>
            api.set({
              split: { ...split, shares: { ...split.shares, [id]: count } },
            })
          }
        />
      </div>
    );
  }

  const isPercent = split.mode === "percent";
  const key = isPercent ? "percents" : "amounts";
  const texts = split[key];
  const isTyped = Boolean(texts[id]);
  const part = resolved.parts[id] ?? 0;
  const type = (text: string) =>
    api.set({ split: { ...split, [key]: withPart(texts, id, text) } });
  return (
    <div className="flex min-h-14 items-center gap-2 py-1">
      <Avatar {...member} />
      <span className="ml-1 min-w-0 flex-1 text-body font-medium">
        {name}
        {(isPercent || draft.currency !== group.currency) && (
          <span className="block text-small font-normal text-muted-foreground tabular-nums">
            {hasShare ? format.money(share, group.currency) : "\u00a0"}
          </span>
        )}
      </span>
      {isTyped && (
        <button
          type="button"
          onClick={() => type("")}
          aria-label={t("release", { name })}
          title={t("release", { name })}
          className="grid size-11 flex-none place-items-center rounded-control text-muted-foreground"
        >
          <Icon name="pin" size={16} />
        </button>
      )}
      <PartField
        label={t(isPercent ? "percentFor" : "amountFor", { name })}
        value={texts[id] ?? ""}
        placeholder={
          isPercent
            ? percentText(part, format.separator)
            : format.plain(part, draft.currency)
        }
        unit={isPercent ? "%" : undefined}
        field={field}
        invalid={api.problem?.field === "split"}
        describedBy={statusId("split")}
        onChange={type}
      />
    </div>
  );
}

/** The ways to split, a row for everybody, and whether it adds up. */
export function SplitRows({
  group,
  api,
  showsStatus = true,
}: Props & {
  /** False when `SplitStatus` stands somewhere else, for example in the footer of a sheet. */
  showsStatus?: boolean;
}) {
  const t = useT(messages);
  const { online } = useSync();
  const { draft, resolved } = api;
  const { mode, members } = draft.split;
  const people = peopleOf(draft, group);
  const all = people.map(({ id }) => id);
  const texts = mode === "percent" ? draft.split.percents : draft.split.amounts;
  const first = all.find((id) => texts[id]) ?? all[0];
  const isEveryone = members.length === all.length;
  const canRemember =
    online && (draft.remember || asDefault(draft, resolved, group) !== null);

  return (
    <div>
      <div className="[&_.segment]:px-0.5">
        <ChoiceGroup
          legend={t("splitHow")}
          hideLegend
          look="segments"
          value={mode}
          onChange={(next) => api.setMode(next as SplitMode)}
          options={MODES.map((value) => ({ value, label: t(value) }))}
        />
      </div>
      {mode === "items" ? (
        <div className="mt-4">
          <SplitItems group={group} api={api} isInSheet={!showsStatus} />
        </div>
      ) : (
        <>
          {/* As high in every mode, so that nothing moves when the mode changes. */}
          <div className="mt-1 flex min-h-11 items-center">
            {mode !== "equal" ? (
              <p className="text-small text-muted-foreground">
                {t(mode === "shares" ? "hintShares" : "hintRest")}
              </p>
            ) : (
              people.length > 2 && (
                <Button
                  variant="quiet"
                  onClick={() =>
                    api.set({
                      split: { ...draft.split, members: isEveryone ? [] : all },
                    })
                  }
                  className="-mr-3 ml-auto text-small underline decoration-1 underline-offset-4"
                >
                  {t(isEveryone ? "selectNone" : "selectAll")}
                </Button>
              )
            )}
          </div>
          <div
            data-parts
            role="group"
            aria-label={t("takesPart")}
            className="divide-y"
          >
            {people.map((member) => (
              <PersonRow
                key={member.id}
                group={group}
                api={api}
                member={member}
                isFirst={member.id === first}
              />
            ))}
          </div>
        </>
      )}
      {showsStatus &&
        (mode !== "items" || hasTooManyItems(draft, resolved.amount)) && (
          <div className="mt-2 border-t pt-1">
            <SplitStatus group={group} api={api} />
          </div>
        )}
      <div className="mt-2 min-h-13 border-t">
        {canRemember && (
          <CheckRow
            label={t("remember")}
            checked={draft.remember}
            onChange={(remember) => api.set({ remember })}
          />
        )}
      </div>
    </div>
  );
}
