"use client";

import { useId } from "react";

import { AppLink } from "../../components/AppLink";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useActions } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Entry, EntryId, Group } from "../../lib/client";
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
    ["h1", "h2"]
      .flatMap((name) => [...area.querySelectorAll(name)])
      .find((each) => each.checkVisibility());
  focus(next ?? heading());
  // The page of a payment that is deleted gets another heading, a moment later.
  const observer = new MutationObserver(() => {
    if (document.activeElement !== document.body) return;
    focus(heading());
  });
  observer.observe(area, { childList: true, subtree: true });
  setTimeout(() => observer.disconnect(), 5000);
}

/** "Ben says he paid you": only whoever got the money can tell. Renders nothing while nothing waits. */
export function PendingPayments({
  group,
  entries,
  hrefOf,
}: {
  group: Group;
  entries: Entry[];
  /** Leads to a payment. Left out where it is open already. */
  hrefOf?: (id: EntryId) => string;
}) {
  const t = useT(messages);
  const format = useFormat();
  const id = useId();
  const { confirmEntry, deleteEntries } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const pending = pendingPayments(group, entries);
  if (pending.length === 0) return null;

  return (
    <ul aria-label={t("title")} className="divide-y">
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
            className="bleed relative flex flex-wrap items-center gap-x-3 bg-wash px-(--m) pt-2 @min-[34rem]/main:pb-2"
          >
            <Avatar {...payer} size={28} />
            <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-3">
              <div className="min-w-0 flex-1">
                <p id={id + entry.id} className="font-medium wrap-anywhere">
                  {hrefOf ? (
                    <AppLink
                      href={hrefOf(entry.id)}
                      overlay="push"
                      className="after:absolute after:inset-0"
                    >
                      {t("says", names)}
                    </AppLink>
                  ) : (
                    t("says", names)
                  )}
                </p>
                <p className="text-meta text-muted">
                  {t("sub", {
                    method: t(entry.method ?? "other"),
                    date: format.date(entry.date),
                  })}
                </p>
              </div>
              {hrefOf && (
                <span className="text-muted">
                  <Icon name="forward" size={16} />
                </span>
              )}
            </div>
            <div className="relative -mt-1 flex flex-wrap gap-x-5 pl-10 @min-[34rem]/main:mt-0 @min-[34rem]/main:pl-0 max-[34rem]:mr-auto">
              <Button
                variant="main"
                aria-describedby={id + entry.id}
                aria-disabled={blocked}
                onClick={({ currentTarget }) =>
                  guard(() => {
                    focusAfter(currentTarget.closest("li"));
                    confirm();
                  })
                }
              >
                <Icon name="check" size={16} />
                {t("gotIt")}
              </Button>
              <Button
                aria-describedby={id + entry.id}
                aria-disabled={blocked}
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
