"use client";

import { useState } from "react";

import { useActions, useSync } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { session } from "../lib/auth/session";
import { errors } from "../lib/i18n/errors";
import { landingUrl } from "../lib/urls";
import { ConfirmDialog } from "./ConfirmDialog";
import { messages } from "./signOut/messages";

/** Signing out removes what is stored here, so it warns about what was never sent. */
export function SignOutDialog({
  everywhere = false,
  onClose,
}: {
  everywhere?: boolean;
  onClose: () => void;
}) {
  const t = useT(messages);
  const e = useT(errors);
  const { queue } = useSync();
  // What was refused will never be sent, so waiting for a connection does not help.
  const unsent = queue.filter(({ state }) => state !== "failed").length;
  const actions = useActions();
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const leave = async () => {
    setState("busy");
    try {
      await session?.signOut(everywhere);
      await actions.signedOut();
      // A fresh page, so nothing of this account stays in memory.
      location.replace(landingUrl());
    } catch {
      setState("failed");
    }
  };

  return (
    <ConfirmDialog
      title={t(everywhere ? "signOutEverywhere" : "signOut")}
      body={
        unsent > 0
          ? t("signOutUnsent", { count: unsent })
          : queue.length > 0
            ? t("signOutFailed", { count: queue.length })
            : t(everywhere ? "signOutEverywhereBody" : "signOutBody")
      }
      confirm={t("signOutNow")}
      harmless={queue.length === 0}
      busy={state === "busy"}
      error={state === "failed" ? e("failed") : undefined}
      onConfirm={leave}
      onClose={onClose}
    />
  );
}
