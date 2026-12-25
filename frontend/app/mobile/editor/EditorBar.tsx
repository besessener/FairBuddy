"use client";

import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { Value } from "../../components/Value";
import { messages } from "../../features/editor/messages";
import type { DraftApi } from "../../features/editor/useEntryDraft";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useGo } from "../../hooks/screen";
import type { Group } from "../../lib/client";
import { forOtherGroup } from "../../lib/forms/draft";
import { handOver } from "../../lib/forms/handoff";
import { sortGroups } from "../../lib/groupList";
import { common } from "../../lib/i18n/messages";
import { groupUrl } from "../../lib/urls";

/** Where the expense goes. The native list lies over the name, so it opens with one tap. */
function GroupChoice({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const go = useGo();
  const groups = sortGroups(
    Object.values(useAppState((state) => state.groups)),
  ).active;
  const hasChoice = groups.length > 1;
  const before = group.name.slice(0, group.name.lastIndexOf(" ") + 1);

  const move = (id: string) => {
    if (api.dirty) handOver(id, forOtherGroup(api.draft, group));
    api.discard();
    void go(groupUrl({ g: id, new: true }), { replace: true });
  };
  return (
    <span className="relative flex min-h-11 max-w-full min-w-0 items-center gap-2 focus-box">
      <span aria-hidden="true" className="text-[1.25rem] leading-none">
        {group.emoji}
      </span>
      <span className="line-clamp-3 min-w-0 leading-tight font-bold wrap-anywhere">
        {before}
        {/* The last word and the chevron share a line. */}
        <span className="inline-flex max-w-full items-center gap-1.5">
          <span className="min-w-0">{group.name.slice(before.length)}</span>
          {hasChoice && <Icon name="down" size={16} />}
        </span>
      </span>
      {hasChoice && (
        <select
          aria-label={t("group")}
          value={group.id}
          onChange={(event) => move(event.target.value)}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        >
          {groups.map(({ id, name, emoji }) => (
            <option key={id} value={id}>
              {emoji} {name}
            </option>
          ))}
        </select>
      )}
    </span>
  );
}

export function EditorBar({
  group,
  api,
  onClose,
  onCurrency,
}: {
  group: Group;
  api: DraftApi;
  onClose: () => void;
  onCurrency: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const { stored, currency } = api.draft;
  return (
    <div className="bleed sticky top-0 z-10 flex min-h-14 flex-wrap items-center gap-1 bg-ground pr-(--m) pl-[calc(var(--m)-0.75rem)] pt-[env(safe-area-inset-top)]">
      <IconButton icon="close" label={c("close")} onClick={onClose} />
      {stored ? (
        <h1 className="line-clamp-2 min-w-0 flex-1 text-head wrap-anywhere">
          {t("editTitle")}
        </h1>
      ) : (
        <div className="flex min-w-28 flex-1">
          <h1 className="sr-only">{t("new")}</h1>
          <GroupChoice group={group} api={api} />
        </div>
      )}
      <Value
        aria-haspopup="dialog"
        aria-label={`${t("currency")}: ${currency}`}
        onClick={onCurrency}
        className="ml-auto font-medium"
      >
        {currency}
      </Value>
    </div>
  );
}
