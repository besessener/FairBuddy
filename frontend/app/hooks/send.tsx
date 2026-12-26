"use client";

import { useRef, useState } from "react";

import type { ApiClient, GroupId } from "../lib/client";
import { ApiError } from "../lib/data/retry";
import { errorKey, errors } from "../lib/i18n/errors";
import { common } from "../lib/i18n/messages";
import { showToast } from "../lib/toast";
import { useActions, useSync } from "./data";
import { useT } from "./i18n";

/** For calls that somebody waits for. One at a time; `send` is false when it did not work, and has said why. */
export function useSend(touches?: GroupId): {
  isBusy: boolean;
  send: (call: (client: ApiClient) => Promise<unknown>) => Promise<boolean>;
} {
  const c = useT(common);
  const e = useT(errors);
  const { run } = useActions();
  const { online } = useSync();
  const [isBusy, setIsBusy] = useState(false);
  const isSending = useRef(false);

  const send = async (call: (client: ApiClient) => Promise<unknown>) => {
    if (isSending.current) return false;
    if (!online) {
      showToast({ text: c("needsConnection") });
      return false;
    }
    isSending.current = true;
    setIsBusy(true);
    try {
      await run(call, touches);
      return true;
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      const key = errorKey(known?.code ?? "internal", known?.fields);
      showToast({ text: e(key), tone: "error" });
      return false;
    } finally {
      isSending.current = false;
      setIsBusy(false);
    }
  };
  return { isBusy, send };
}
