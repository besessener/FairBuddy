"use client";

import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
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

/** Where the expense goes. The native list lies over the chip, so it opens with one tap. */
function GroupChoice({ group, api }: { group: Group; api: DraftApi }) {
  const t = useT(messages);
  const go = useGo();
  const groups = sortGroups(
    Object.values(useAppState((state) => state.groups)),
  ).active;
  const hasChoice = groups.length > 1;

  const move = (id: string) => {
    if (api.dirty) handOver(id, forOtherGroup(api.draft, group));
    api.discard();
    void go(groupUrl({ g: id, new: true }), { replace: true });
  };
  return (
    <span className="relative flex min-h-11 max-w-full min-w-0 items-center gap-2 rounded-control pr-1 has-focus-visible:outline-2 has-focus-visible:outline-foreground">
      <GroupMark group={group} size={36} />
      <span className="line-clamp-2 min-w-0 text-row wrap-anywhere">
        {group.name}
      </span>
      {hasChoice && <Icon name="down" size={16} />}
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
    <div className="sticky top-0 z-10 -mx-4 flex min-h-14 items-center gap-1 bg-background px-1 pt-[env(safe-area-inset-top)] md:-mx-6 md:px-3">
      <IconButton icon="close" label={c("close")} onClick={onClose} />
      {stored ? (
        <h1 className="line-clamp-2 min-w-0 flex-1 text-title wrap-anywhere">
          {t("editTitle")}
        </h1>
      ) : (
        <div className="flex min-w-0 flex-1">
          <h1 className="sr-only">{t("new")}</h1>
          <GroupChoice group={group} api={api} />
        </div>
      )}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`${t("currency")}: ${currency}`}
        onClick={onCurrency}
        className="button button-quiet gap-1 px-3"
      >
        {currency}
        <Icon name="down" size={16} />
      </button>
    </div>
  );
}
