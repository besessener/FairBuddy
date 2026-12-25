"use client";

import { useId } from "react";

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

/** The buttons go away with their payment: on to the next one, or to the heading of the page. */
function focusAfter(item: Element | null): void {
  const next = item?.nextElementSibling ?? item?.previousElementSibling;
  const area = item?.closest("[data-panel], main");
  if (!area) return;
  const focus = (target: Element | null | undefined) => {
    if (!(target instanceof HTMLElement)) return;
    target.tabIndex = -1;
    target.focus({ preventScroll: !next });
  };
  // The list stays in the page, hidden, while an entry is open.
  const heading = () =>
    [...area.querySelectorAll("h1, h2")].find((each) => each.checkVisibility());
  focus(next ?? heading());
  // The page of a payment that is deleted gets another heading, a moment later.
  const observer = new MutationObserver(() => {
    if (document.activeElement !== document.body) return;
    focus(heading());
  });
  observer.observe(area, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 5000);
}

const ACTION = "min-h-12 @min-[40rem]/main:pointer-fine:min-h-10";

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
  const id = useId();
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
          <li
            key={entry.id}
            className="rounded-card bg-card p-4 card-lift @min-[40rem]/main:flex @min-[40rem]/main:items-center @min-[40rem]/main:gap-6 @min-[40rem]/main:py-3"
          >
            <div className="flex min-w-0 items-center gap-3 @min-[40rem]/main:flex-1">
              <Avatar {...payer} />
              <div className="min-w-0">
                <p
                  id={id + entry.id}
                  className="text-body font-semibold wrap-anywhere"
                >
                  {t("says", names)}
                </p>
                <p className="text-small text-muted-foreground">
                  {t("sub", {
                    method: t(entry.method ?? "other"),
                    date: format.date(entry.date),
                  })}
                </p>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(7.5rem,100%),1fr))] gap-3 @min-[40rem]/main:mt-0 @min-[40rem]/main:flex @min-[40rem]/main:flex-none">
              <Button
                icon="check"
                aria-describedby={id + entry.id}
                aria-disabled={blocked}
                className={ACTION}
                onClick={({ currentTarget }) =>
                  guard(() => {
                    focusAfter(currentTarget.closest("li"));
                    confirm();
                  })
                }
              >
                {t("gotIt")}
              </Button>
              <Button
                variant="quiet"
                aria-describedby={id + entry.id}
                aria-disabled={blocked}
                className={ACTION}
                onClick={({ currentTarget }) =>
                  guard(() => {
                    focusAfter(currentTarget.closest("li"));
                    deny();
                  })
                }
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
