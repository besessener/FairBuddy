"use client";

import { Avatar } from "../../components/Avatar";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { participants, peopleOf } from "../../lib/forms/draft";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";

/** Everybody over their live share; from five people on the line moves sideways. A tap takes a person out or in, or opens the split when that needs more. */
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
      className="run-off mt-0.5 px-0 roomy:mt-1.5 md:mx-0"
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
            className={`flex flex-col items-center px-1 py-0.5 -outline-offset-3 ${people.length > 4 ? "basis-[22%]" : "basis-1/4"}`}
          >
            <span
              className={`[@media(height<40rem)]:*:size-9 ${isIn ? "" : "opacity-35 [filter:grayscale(1)]"}`}
            >
              <Avatar {...member} size={44} />
            </span>
            <span
              className={`mt-1 max-w-20 truncate text-meta ${isIn ? "font-medium" : "text-muted"}`}
            >
              {name}
            </span>
            <span className={`text-meta figures ${isIn ? "" : "text-muted"}`}>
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
