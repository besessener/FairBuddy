"use client";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { useActions } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Entry, Group } from "../../lib/client";
import { haptic } from "../../lib/haptics";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";
import { pendingPayments } from "./payments";

/** "Ben says he paid you": only whoever got the money can tell. Renders nothing while nothing waits. */
export function PendingPayments({
  group,
  entries,
}: {
  group: Group;
  entries: Entry[];
}) {
  const t = useT(messages);
  const format = useFormat();
  const { confirmEntry, deleteEntries } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const pending = pendingPayments(group, entries);
  if (pending.length === 0) return null;

  return (
    <ul aria-label={t("title")} className="space-y-3">
      {pending.map(({ entry, payer }) => {
        const names = {
          name: payer.name,
          amount: format.money(entry.amount, entry.currency),
        };
        const confirm = () => {
          confirmEntry(group.id, entry.id);
          haptic("saved");
          showToast({ text: t("confirmed", names) });
        };
        const deny = () => {
          const { undo } = deleteEntries(group.id, [entry.id]);
          showToast({ text: t("denied", names), undo: undo ?? undefined });
        };
        return (
          <li key={entry.id} className="rounded-card bg-card p-4 card-lift">
            <div className="flex items-center gap-3">
              <Avatar {...payer} />
              <div className="min-w-0">
                <p className="text-body font-semibold">{t("says", names)}</p>
                <p className="text-small text-muted-foreground">
                  {t("sub", {
                    method: t(entry.method ?? "other"),
                    date: format.date(entry.date),
                  })}
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(7.5rem,1fr))] gap-3">
              <Button
                icon="check"
                aria-disabled={blocked}
                onClick={() => guard(confirm)}
              >
                {t("gotIt")}
              </Button>
              <Button
                variant="quiet"
                aria-disabled={blocked}
                className="min-h-12"
                onClick={() => guard(deny)}
              >
                {t("notReceived")}
              </Button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
