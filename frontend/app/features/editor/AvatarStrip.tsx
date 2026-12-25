"use client";

import { Avatar } from "../../components/Avatar";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { participants, peopleOf } from "../../lib/forms/draft";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";

/** Everybody over their live share. A tap takes a person out or in, or opens the split when that needs more. */
export function AvatarStrip({
  group,
  api,
  onOpenSplit,
}: {
  group: Group;
  api: DraftApi;
  onOpenSplit: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const { draft, resolved } = api;
  const { mode } = draft.split;
  const canToggle = mode === "equal" || mode === "shares";
  const inIt = participants(draft, group);
  // Without a rate, or while it does not add up, nobody has a share yet.
  const hasShares = Object.keys(resolved.shares).length > 0;

  return (
    <div
      role="group"
      aria-label={t("takesPart")}
      className="-mx-4 flex overflow-x-auto px-3 [scrollbar-width:none]"
    >
      {peopleOf(draft, group).map((member) => {
        const isIn = inIt.includes(member.id);
        const share = resolved.shares[member.id] ?? 0;
        const name = member.id === group.me ? c("you") : member.name;
        return (
          <button
            key={member.id}
            type="button"
            aria-pressed={canToggle ? isIn : undefined}
            onClick={() => (canToggle ? api.toggle(member.id) : onOpenSplit())}
            className="pressable flex min-w-16 flex-1 flex-col items-center rounded-control px-0.5 py-1 focus-visible:-outline-offset-2"
          >
            <span
              className={
                isIn
                  ? "rounded-full"
                  : "rounded-full opacity-45 outline-2 outline-offset-1 outline-foreground outline-dashed"
              }
            >
              <Avatar {...member} size={40} />
            </span>
            <span
              className={`mt-1 max-w-20 truncate text-[0.75rem] leading-4 font-medium ${isIn ? "" : "text-muted-foreground line-through"}`}
            >
              {name}
            </span>
            <span className="text-[0.75rem] leading-4 whitespace-nowrap text-muted-foreground tabular-nums">
              {isIn && hasShares
                ? format.money(share, group.currency)
                : isIn
                  ? "\u00a0"
                  : "–"}
            </span>
          </button>
        );
      })}
    </div>
  );
}
