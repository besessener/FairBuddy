"use client";

import { useState } from "react";

import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { announce } from "../../lib/announce";
import { errors } from "../../lib/i18n/errors";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";

/** Puts everything into one file and downloads it. */
export function useBackup(): {
  isBusy: boolean;
  blocked: true | undefined;
  save: () => void;
} {
  const t = useT(messages);
  const e = useT(errors);
  const { exportAll } = useActions();
  const { guard, blocked } = useOnlineOnly();
  const [isBusy, setIsBusy] = useState(false);

  const save = async () => {
    setIsBusy(true);
    announce(t("preparing"));
    try {
      const [backup, { saveBackup }] = await Promise.all([
        exportAll(),
        import("../export/save"),
      ]);
      saveBackup(backup, "FairBuddy");
    } catch {
      showToast({ text: e("failed"), tone: "error" });
    } finally {
      setIsBusy(false);
    }
  };
  return { isBusy, blocked, save: () => guard(() => void save()) };
}
