"use client";

import { Menu } from "../../components/Menu";
import { useActions } from "../../hooks/data";
import { useLanguage, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Entry, Group } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { openOverlay } from "../../lib/navigate";
import { showToast } from "../../lib/toast";
import { type GroupViewName, groupUrl } from "../../lib/urls";
import { messages } from "./messages";

/** Everything about a group that is not needed every day. */
export function MoreMenu({
  group,
  entries,
}: {
  group: Group;
  entries: Entry[];
}) {
  const t = useT(messages);
  const c = useT(common);
  const language = useLanguage();
  const { linkGroup } = useActions();
  const { guard } = useOnlineOnly();
  const { name, pinned, archived } = group;
  const show = (view: GroupViewName) => () =>
    openOverlay(groupUrl({ g: group.id, view }));
  const archive = () => {
    linkGroup(group.id, { archived: !archived });
    showToast({
      text: t(archived ? "unarchivedNow" : "archivedNow", { name }),
      undo: () => linkGroup(group.id, { archived }),
    });
  };
  const exportCsv = async () => {
    const { saveCsv } = await import("../../features/export/save");
    saveCsv(group, entries, language);
  };
  return (
    <Menu
      label={c("more")}
      items={[
        { label: t("activity"), icon: "activity", onSelect: show("activity") },
        { label: t("insights"), icon: "chart", onSelect: show("insights") },
        { label: t("recurring"), icon: "repeat", onSelect: show("recurring") },
        { label: t("settings"), icon: "settings", onSelect: show("settings") },
        {
          label: t("csv"),
          icon: "download",
          onSelect: () => void exportCsv(),
        },
        {
          label: t(pinned ? "unpin" : "pin"),
          icon: "pin",
          onSelect: () =>
            guard(() => void linkGroup(group.id, { pinned: !pinned })),
        },
        {
          label: t(archived ? "unarchive" : "archive"),
          icon: "archive",
          onSelect: () => guard(archive),
        },
      ]}
    />
  );
}
