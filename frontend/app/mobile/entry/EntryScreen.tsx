"use client";

import { Button } from "../../components/Button";
import { Menu } from "../../components/Menu";
import { EntryDetails } from "../../features/entry/EntryDetails";
import { messages } from "../../features/entry/messages";
import { useDeleteEntry } from "../../features/entry/useDeleteEntry";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useGroupUrl } from "../../hooks/screen";
import type { Group } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { closeOverlay, moveOverlay } from "../../lib/navigate";
import { groupUrl, withoutOverlay } from "../../lib/urls";
import { Bar } from "../Bar";

/** The list deletes with the same code, which is here already: a file of its own would put more into others. */
export { DeleteEntry } from "../../features/entry/DeleteEntry";

/** One entry over the list, which stays as it was. */
export function EntryScreen({ group }: { group: Group }) {
  const t = useT(messages);
  const c = useT(common);
  const url = useGroupUrl()!;
  const id = url.e!;
  const base = withoutOverlay(url);
  const entry = useAppState((state) => state.entries[group.id]?.[id]);
  const { blocked, guard } = useOnlineOnly();
  const close = () => void closeOverlay(groupUrl(base));
  const { remove, dialog } = useDeleteEntry(group, close);
  const isExpense = entry && entry.kind !== "payment";

  return (
    <>
      <Bar onBack={close}>
        {isExpense && (
          <Button
            icon="edit"
            className="min-w-11"
            aria-disabled={blocked}
            onClick={() =>
              guard(() => moveOverlay(groupUrl({ ...base, e: id, edit: true })))
            }
          >
            {/* Large text on a small phone leaves only the pencil. */}
            <span className="truncate max-[13rem]:sr-only">{c("edit")}</span>
          </Button>
        )}
        {entry && (
          <Menu
            label={t("options")}
            items={[
              ...(isExpense
                ? [
                    {
                      label: t("duplicate"),
                      icon: "duplicate" as const,
                      onSelect: () =>
                        moveOverlay(groupUrl({ ...base, new: true, copy: id })),
                    },
                  ]
                : []),
              {
                label: c("delete"),
                icon: "trash" as const,
                danger: true,
                onSelect: () => remove(entry),
              },
            ]}
          />
        )}
      </Bar>
      <div className="pt-2">
        <EntryDetails group={group} entryId={id} heading="h1" />
      </div>
      {dialog}
    </>
  );
}
