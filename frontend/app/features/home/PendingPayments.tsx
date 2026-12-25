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
            className="bleed relative flex flex-wrap items-center gap-x-3 bg-wash px-(--m) pt-2"
          >
            <Avatar {...payer} size={28} />
            <p
              id={id + entry.id}
              className="min-w-0 flex-1 font-medium wrap-anywhere"
            >
              {hrefOf ? (
                <AppLink
                  href={hrefOf(entry.id)}
                  overlay="push"
                  className="after:absolute after:inset-x-0 after:top-0 after:h-11"
                >
                  {t("says", names)}
                </AppLink>
              ) : (
                t("says", names)
              )}
            </p>
            <div className="relative flex basis-full flex-wrap-reverse items-center gap-x-5 pl-10 @min-[40rem]/main:basis-auto @min-[40rem]/main:pl-0">
              <div className="mr-auto flex flex-wrap gap-x-5">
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
              <span className="text-meta text-muted">
                {t("sub", {
                  method: t(entry.method ?? "other"),
                  date: format.date(entry.date),
                })}
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
