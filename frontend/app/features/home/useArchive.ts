"use client";

import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Group } from "../../lib/client";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";

/** Into the archive or out of it, with a way back. */
export function useArchive(): (group: Group) => void {
  const t = useT(messages);
  const { linkGroup } = useActions();
  const { guard } = useOnlineOnly();
  return ({ id, name, archived }) =>
    guard(() => {
      linkGroup(id, { archived: !archived });
      showToast({
        text: t(archived ? "unarchivedNow" : "archivedNow", { name }),
        undo: () => linkGroup(id, { archived }),
      });
    });
}
