"use client";

import { Menu } from "../../components/Menu";
import { useT } from "../../hooks/i18n";
import type { GroupId } from "../../lib/client";
import { common } from "../../lib/i18n/messages";
import { openOverlay } from "../../lib/navigate";
import { type GroupViewName, groupUrl } from "../../lib/urls";
import { messages } from "./messages";

/** The other views of a group, which are tabs on a desktop. What can be done with the group is in its settings. */
export function MoreMenu({ group }: { group: GroupId }) {
  const t = useT(messages);
  const c = useT(common);
  const show = (view: GroupViewName) => () =>
    openOverlay(groupUrl({ g: group, view }));
  return (
    <Menu
      label={c("more")}
      items={[
        { label: t("activity"), icon: "activity", onSelect: show("activity") },
        { label: t("insights"), icon: "chart", onSelect: show("insights") },
        { label: t("recurring"), icon: "repeat", onSelect: show("recurring") },
        { label: t("settings"), icon: "settings", onSelect: show("settings") },
      ]}
    />
  );
}
