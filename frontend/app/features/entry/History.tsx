"use client";

import { useRef } from "react";

import { Button } from "../../components/Button";
import { ErrorBlock } from "../../components/ErrorBlock";
import { Icon } from "../../components/Icon";
import { SkeletonRows } from "../../components/SkeletonRows";
import { useActions, useResource } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Entry, EntryActivity, Group } from "../../lib/client";
import { draftOf } from "../../lib/forms/draft";
import { handOver } from "../../lib/forms/handoff";
import { categories, colors, common, kinds } from "../../lib/i18n/messages";
import { openOverlay } from "../../lib/navigate";
import { showToast } from "../../lib/toast";
import { groupUrl } from "../../lib/urls";
import { shownChanges } from "../activity/changes";
import { localDay } from "../activity/feed";
import { messages as activityMessages } from "../activity/messages";
import { sentenceOf } from "../activity/sentence";
import { canBringBack, inputOf, samePayers } from "./entry";
import { messages } from "./messages";
import { useEntryWords } from "./words/useEntryWords";

function Step({
  group,
  entry,
  step,
  after,
  onRestored,
}: {
  group: Group;
  entry: Entry;
  step: EntryActivity;
  /** The version that this step made. */
  after: Pick<Entry, "payers">;
  onRestored: () => void;
}) {
  const t = useT(messages);
  const a = useT(activityMessages);
  const category = useT(categories);
  const kind = useT(kinds);
  const color = useT(colors);
  const format = useFormat();
  const words = useEntryWords(group);
  const { updateEntry } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const { before } = step;
  const { key, ...names } = sentenceOf(step, group);
  const time = `${format.date(localDay(step.at))}, ${format.time(step.at)}`;
  const changes = shownChanges(step, {
    money: (amount, currency) => format.money(amount, currency),
    date: (date) => format.date(date),
    category,
    color,
    kind,
  }).filter(({ field }) => field !== "payers" || !samePayers(before, after));

  const bringBack = (version: NonNullable<typeof before>) => {
    if (!canBringBack(version, entry, group)) {
      // The editor names whoever has left.
      const { separator } = format;
      handOver(entry.id, draftOf(entry, group, separator, version));
      return openOverlay(groupUrl({ g: group.id, e: entry.id, edit: true }));
    }
    const { undo } = updateEntry(group.id, entry.id, {
      ...inputOf(version),
      version: entry.version,
    });
    showToast({ text: t("broughtBack"), undo: undo ?? undefined });
    onRestored();
  };

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <div className="min-w-0 flex-[1_1_10rem]">
          <p className="wrap-anywhere">
            {a(key, { ...names, title: words.title(entry) })}
          </p>
          <p className="text-small text-muted-foreground">{time}</p>
        </div>
        {before && (
          <Button
            variant="quiet"
            icon="undo"
            aria-label={t("bringBackLabel", { time })}
            aria-disabled={blocked}
            onClick={() => guard(() => bringBack(before))}
            className="-mr-3 text-small"
          >
            {t("bringBack")}
          </Button>
        )}
      </div>
      {changes.length > 0 && (
        <ul className="mt-1 text-small">
          {changes.map(({ field, values }) => (
            <li
              key={field}
              className="flex flex-wrap items-center gap-x-1.5 wrap-anywhere"
            >
              <span className="text-muted-foreground">{a(field)}</span>
              {values && (
                <>
                  <span className="text-muted-foreground">{values.from}</span>
                  <Icon name="arrow" size={16} />
                  <span className="sr-only">{a("to")}</span>
                  <span className="font-semibold">{values.to}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** Who changed what, newest first. Loaded when somebody asks for it. */
export function History({ group, entry }: { group: Group; entry: Entry }) {
  const c = useT(common);
  const box = useRef<HTMLDivElement>(null);
  const { status, data, reload } = useResource(
    `history:${entry.id}:${entry.version}`,
    (client, signal) => client.getEntry(group.id, entry.id, signal),
  );
  const content = () => {
    if (data)
      return (
        <ul className="divide-y">
          {data.history.map((step, index) => (
            <Step
              key={step.id}
              group={group}
              entry={entry}
              step={step}
              after={data.history[index - 1]?.before ?? entry}
              // The button is gone as soon as the new history comes.
              onRestored={() => box.current?.focus({ preventScroll: true })}
            />
          ))}
        </ul>
      );
    if (status === "failed")
      return <ErrorBlock title={c("loadFailed")} onRetry={reload} />;
    return <SkeletonRows rows={2} />;
  };
  return (
    <div ref={box} tabIndex={-1}>
      {content()}
    </div>
  );
}
