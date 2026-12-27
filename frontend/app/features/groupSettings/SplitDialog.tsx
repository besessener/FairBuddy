"use client";

import { useState } from "react";

import { Avatar } from "../../components/Avatar";
import { Slab } from "../../components/Slab";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { Dialog } from "../../components/Dialog";
import { Stepper } from "../../components/Stepper";
import { useActions } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Group } from "../../lib/client";
import { percentText } from "../../lib/forms/draft";
import { haptic } from "../../lib/prefs";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { PartField } from "../editor/PartField";
import { choiceOf, resolve, type SplitChoice } from "./defaultSplit";
import { sortMembers } from "./members";
import { messages } from "./messages";

const MODES = ["equal", "shares", "percent"] as const;

export function SplitDialog({
  group,
  onClose,
}: {
  group: Group;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const { separator } = useFormat();
  const { updateGroup } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const members = sortMembers(group).here;
  const ids = members.map(({ id }) => id);
  const asText = (points: number) => percentText(points, separator);
  const [choice, setChoice] = useState<SplitChoice>(() =>
    choiceOf(group.defaultSplit, ids, asText),
  );
  const [isRefused, setRefused] = useState(false);
  const { split, percents, left } = resolve(choice, ids);
  const change = (next: Partial<SplitChoice>) => {
    setChoice({ ...choice, ...next });
    setRefused(false);
  };

  const { mode } = choice;
  const part = t("percentOf", { number: asText(Math.abs(left)) });
  const problem = split
    ? null
    : mode === "shares"
      ? t("noShares")
      : left === 0
        ? t("unreadable")
        : t(left > 0 ? "left" : "over", { part });

  const save = () => {
    if (!split) {
      setRefused(true);
      haptic("rejected");
      return;
    }
    const { undo } = updateGroup(group.id, { defaultSplit: split });
    haptic("saved");
    showToast({ text: t("saved"), undo: undo ?? undefined });
    onClose();
  };

  return (
    <Dialog
      title={t("split")}
      onClose={onClose}
      footer={
        <>
          {/* The slab says it to the eyes. */}
          <p role={isRefused ? "alert" : "status"} className="sr-only">
            {problem}
          </p>
          <Slab
            icon="check"
            aria-disabled={blocked ?? (problem ? true : undefined)}
            onClick={() => guard(save)}
          >
            {problem ?? c("save")}
          </Slab>
        </>
      }
    >
      <ChoiceGroup
        legend={t("split")}
        hideLegend
        className="run-off tabs-small"
        value={mode}
        onChange={(next) => change({ mode: next as SplitChoice["mode"] })}
        options={MODES.map((value) => ({ value, label: t(value) }))}
      />
      {mode === "equal" ? (
        <p className="py-5">{t("equalBody")}</p>
      ) : (
        <ul data-parts className="mt-3 divide-y">
          {members.map((member) => {
            const { id, name } = member;
            return (
              <li
                key={id}
                className="flex min-h-15 flex-wrap items-center justify-end gap-3 py-2"
              >
                <Avatar {...member} />
                <span className="min-w-0 flex-[1_1_3.5rem] font-medium wrap-anywhere">
                  {id === group.me ? c("you") : name}
                </span>
                {mode === "shares" ? (
                  <Stepper
                    label={t("sharesFor", { name })}
                    value={choice.shares[id] ?? 0}
                    onChange={(count) =>
                      change({ shares: { ...choice.shares, [id]: count } })
                    }
                  />
                ) : (
                  <PartField
                    label={t("percentFor", { name })}
                    value={choice.percents[id] ?? ""}
                    placeholder={asText(percents[id] ?? 0)}
                    unit="%"
                    invalid={isRefused}
                    onChange={(text) =>
                      change({ percents: { ...choice.percents, [id]: text } })
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
