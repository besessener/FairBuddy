"use client";

import { AppLink } from "../components/AppLink";
import { Icon } from "../components/Icon";
import { IconButton } from "../components/IconButton";
import { Menu } from "../components/Menu";
import { EntryDetails } from "../features/entry/EntryDetails";
import { useT } from "../hooks/i18n";
import { useOnlineOnly } from "../hooks/online";
import type { Entry, Group } from "../lib/client";
import { common } from "../lib/i18n/messages";
import { moveOverlay } from "../lib/navigate";
import { type GroupUrl, groupUrl, withoutOverlay } from "../lib/urls";
import { Panel } from "./Desk";
import { stayHere } from "./focus";
import { useRows } from "./LedgerView";
import { messages } from "./messages";
import { useDelete } from "./useDelete";
import { useEntryWords } from "../features/entry/words/useEntryWords";

/** One entry, with its neighbours of the list one click away. */
export function EntryPanel({
  group,
  entries,
  url,
  onClose,
}: {
  group: Group;
  entries: Entry[];
  url: GroupUrl;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const words = useEntryWords(group);
  const { guard, blocked } = useOnlineOnly();
  const { rows } = useRows(group, entries, url);
  const { remove, dialog } = useDelete(
    group,
    url,
    rows.map((row) => row.id),
  );
  const id = url.e!;
  const base = withoutOverlay(url);
  const index = rows.findIndex((entry) => entry.id === id);
  const entry = entries.find((other) => other.id === id);
  const isExpense = entry !== undefined && entry.kind !== "payment";

  const beside = (by: 1 | -1) => {
    const next = index === -1 ? undefined : rows[index + by];
    return {
      "aria-disabled": next ? undefined : true,
      onClick: () => {
        if (!next) return;
        stayHere();
        moveOverlay(groupUrl({ ...base, e: next.id }));
      },
    };
  };
  const editHref = groupUrl({ ...base, e: id, edit: true });

  return (
    <Panel
      title={entry ? words.title(entry) : t("entry")}
      focusKey={id}
      hideTitle
      onBack={
        <>
          <IconButton
            icon="down"
            className="[&_svg]:rotate-180"
            label={t("previousEntry")}
            shortcut="K"
            {...beside(-1)}
          />
          <IconButton
            icon="down"
            label={t("nextEntry")}
            shortcut="J"
            {...beside(1)}
          />
        </>
      }
      actions={
        entry && (
          <>
            {isExpense && (
              <AppLink
                href={editHref}
                overlay="replace"
                aria-disabled={blocked}
                aria-keyshortcuts="e"
                title="(E)"
                onClick={(event) => {
                  if (!blocked) return;
                  event.preventDefault();
                  guard(() => undefined);
                }}
                className="button button-quiet min-h-10 text-[0.9375rem]"
              >
                <Icon name="edit" size={16} />
                {c("edit")}
              </AppLink>
            )}
            <Menu
              label={t("entryOptions")}
              items={[
                ...(isExpense
                  ? [
                      {
                        label: t("duplicate"),
                        icon: "duplicate" as const,
                        onSelect: () =>
                          moveOverlay(
                            groupUrl({ ...base, new: true, copy: id }),
                          ),
                      },
                    ]
                  : []),
                {
                  label: c("delete"),
                  icon: "trash",
                  danger: true,
                  onSelect: () => remove([entry]),
                },
              ]}
            />
          </>
        )
      }
      onClose={onClose}
    >
      <EntryDetails group={group} entryId={id} />
      {dialog}
    </Panel>
  );
}
