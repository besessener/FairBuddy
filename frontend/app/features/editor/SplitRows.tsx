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
  parsePart,
  peopleOf,
  percentText,
  withPart,
} from "../../lib/forms/draft";
import { parsePercent } from "../../lib/forms/amount";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { PartField } from "./PartField";
import { SplitStatus, statusId } from "./SplitStatus";
import type { DraftApi } from "./useEntryDraft";
import { usePeopleSearch } from "./usePeopleSearch";

const SplitItems = dynamic(
  () => import("./SplitItems").then((module) => module.SplitItems),
  { ssr: false, loading: () => <SkeletonRows rows={5} /> },
);

const LINE = "mt-1 flex min-h-11 items-center";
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
  isUnreadable,
}: Props & { member: Member; isFirst: boolean; isUnreadable: boolean }) {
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
    <Money amount={share} currency={group.currency} className="font-medium" />
  );
  const field = isFirst ? "split" : undefined;

  if (split.mode === "equal") {
    const isIn = split.members.includes(id);
    return (
      <label className="flex min-h-14 cursor-pointer select-none flex-wrap items-center justify-end gap-3 py-1">
        <input
          type="checkbox"
          data-field={field}
          checked={isIn}
          onChange={() => api.toggle(id)}
          className="check"
        />
        <Avatar {...member} />
        <span
          className={`min-w-0 flex-[1_1_3.5rem] font-medium wrap-anywhere ${isIn ? "" : "text-muted"}`}
        >
          {name}
        </span>
        {isIn && amount}
      </label>
    );
  }

  if (split.mode === "shares") {
    return (
      <div className="flex min-h-14 flex-wrap items-center justify-end gap-3 py-1">
        <Avatar {...member} />
        <span className="min-w-0 flex-[1_1_3.5rem] font-medium wrap-anywhere hyphens-auto">
          {name}
          <span className="block text-meta font-normal text-muted figures">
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
    <div className="flex min-h-14 flex-wrap items-center justify-end gap-2 py-1">
      <Avatar {...member} />
      <span className="ml-1 min-w-0 flex-[1_1_3.5rem] font-medium wrap-anywhere hyphens-auto">
        {name}
        {(isPercent || draft.currency !== group.currency) && (
          <span className="block text-meta font-normal text-muted figures">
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
          className="grid size-11 flex-none place-items-center text-muted"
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
        invalid={
          api.problem?.field === "split" &&
          (isUnreadable || api.problem.code !== "format")
        }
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
  const everybody = peopleOf(draft, group);
  const all = everybody.map(({ id }) => id);
  const isEveryone = members.length === all.length;
  const pickAll = mode === "equal" && all.length > 2 && (
    <Button
      onClick={() =>
        api.set({ split: { ...draft.split, members: isEveryone ? [] : all } })
      }
      className="ml-auto flex-none text-meta"
    >
      {t(isEveryone ? "selectNone" : "selectAll")}
    </Button>
  );
  const { search, people } = usePeopleSearch(everybody, group, pickAll);
  const texts = mode === "percent" ? draft.split.percents : draft.split.amounts;
  const unreadable = people.filter(({ id }) => {
    const text = texts[id]?.trim();
    if (!text || (mode !== "exact" && mode !== "percent")) return false;
    const part =
      mode === "percent" ? parsePercent(text) : parsePart(text, draft.currency);
    return part === null;
  });
  const first = (
    unreadable[0] ??
    people.find(({ id }) => texts[id]) ??
    people[0]
  )?.id;
  const canRemember =
    online && (draft.remember || asDefault(draft, resolved, group) !== null);

  return (
    <div>
      <ChoiceGroup
        legend={t("splitHow")}
        hideLegend
        value={mode}
        onChange={(next) => api.setMode(next as SplitMode)}
        options={MODES.map((value) => ({ value, label: t(value) }))}
        className="run-off justify-between"
      />
      {mode === "items" ? (
        <SplitItems group={group} api={api} isInSheet={!showsStatus} />
      ) : (
        <>
          {/* In a sheet as high in every mode, so that nothing moves when the mode changes. In the panel of the
          desktop, where height is scarce, the button stands beside the heading. */}
          {mode !== "equal" ? (
            <p
              className={`text-meta text-muted ${showsStatus ? "py-2" : LINE}`}
            >
              {t(mode === "shares" ? "hintShares" : "hintRest")}
            </p>
          ) : (
            !search && (
              <div className={showsStatus ? "absolute -top-3.5 right-0" : LINE}>
                {pickAll}
              </div>
            )
          )}
          {search}
          <div
            data-parts
            role="group"
            aria-label={t("takesPart")}
            className={mode === "equal" || mode === "shares" ? "divide-y" : ""}
          >
            {people.map((member) => (
              <PersonRow
                key={member.id}
                group={group}
                api={api}
                member={member}
                isFirst={member.id === first}
                isUnreadable={unreadable.includes(member)}
              />
            ))}
          </div>
        </>
      )}
      {showsStatus &&
        (mode !== "items" || hasTooManyItems(draft, resolved.amount)) && (
          <div className="border-t-2 border-ink">
            <SplitStatus group={group} api={api} />
          </div>
        )}
      {(canRemember || !showsStatus) && (
        <div className={`min-h-13 ${canRemember ? "border-t" : ""}`}>
          {canRemember && (
            <CheckRow
              label={t("remember")}
              checked={draft.remember}
              onChange={(remember) => api.set({ remember })}
            />
          )}
        </div>
      )}
    </div>
  );
}
