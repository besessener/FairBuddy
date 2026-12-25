"use client";

import {
  type ReactNode,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";

import { useActions, useHome, useTrialGroups } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { getHost, subscribeHost } from "../../lib/host";
import { showToast } from "../../lib/toast";
import { messages } from "./move/messages";
import { MoveTrial } from "./MoveTrial";

const DISMISSED = "moveTrial";

/** Asks once after signing in what should happen to the groups of the trial; later it is in the settings. */
export const MoveTrialDialog: () => ReactNode = () => {
  const t = useT(messages);
  const { readLast, writeLast } = useActions();
  const { status } = useHome();
  const isWaiting = useTrialGroups().length > 0 && status === "ready";
  const hasDialog = useSyncExternalStore(
    subscribeHost,
    () => getHost() !== null,
    () => false,
  );
  const [state, setState] = useState<"unknown" | "open" | "closed">("unknown");

  const canAsk = isWaiting && !hasDialog && state === "unknown";
  useEffect(() => {
    if (!canAsk) return;
    let isGone = false;
    void readLast<boolean>(DISMISSED).then((wasDismissed) => {
      if (!isGone) setState(wasDismissed ? "closed" : "open");
    });
    return () => {
      isGone = true;
    };
  }, [canAsk, readLast]);

  if (state !== "open") return null;
  return (
    <MoveTrial
      onClose={() => setState("closed")}
      onLater={() => {
        setState("closed");
        void writeLast(DISMISSED, true);
        showToast({ text: t("laterDone") });
      }}
    />
  );
};
