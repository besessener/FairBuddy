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

  const people = peopleOf(draft, group);

  return (
    <div
      role="group"
      aria-label={t("takesPart")}
      className={`run-off ${people.length > 4 ? "gap-2" : ""}`}
    >
      {people.map((member) => {
        const isIn = inIt.includes(member.id);
        const share = resolved.shares[member.id] ?? 0;
        const name = member.id === group.me ? c("you") : member.name;
        return (
          <button
            key={member.id}
            type="button"
            aria-pressed={canToggle ? isIn : undefined}
            onClick={() => (canToggle ? api.toggle(member.id) : onOpenSplit())}
            className="flex min-w-14 flex-1 flex-col items-center py-1 focus-visible:-outline-offset-3"
          >
            <span className={isIn ? undefined : "opacity-35 grayscale"}>
              <Avatar {...member} size={44} />
            </span>
            <span
              className={`mt-1 max-w-20 truncate text-meta ${isIn ? "" : "text-muted"}`}
            >
              {name}
            </span>
            <span className="text-meta whitespace-nowrap text-muted tabular-nums">
              {isIn && hasShares
                ? format.money(share, group.currency)
                : isIn
                  ? "\u00a0"
                  : t("notIn")}
            </span>
          </button>
        );
      })}
    </div>
  );
}
