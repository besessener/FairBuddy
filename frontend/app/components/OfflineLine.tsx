"use client";

import { type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";

import { useActions, useSync } from "../hooks/data";
import { useFormat, useT } from "../hooks/i18n";
import { isTask, useGo, useGroupUrl, useLayout } from "../hooks/screen";
import { announce } from "../lib/announce";
import { session } from "../lib/auth/session";
import { common } from "../lib/i18n/messages";
import { applyUpdate, subscribeUpdate, updateReady } from "../lib/update";
import { groupsUrl, loginUrl } from "../lib/urls";
import { AppLink } from "./AppLink";
import { Icon } from "./Icon";
import { messages } from "./messages";

const ACTION =
  "inline-flex min-h-9 items-center px-1 font-semibold text-foreground underline underline-offset-4 pointer-coarse:-my-1 pointer-coarse:min-h-11";

function Line({ children }: { children: ReactNode }) {
  return (
    <div className="border-b bg-muted text-small text-muted-foreground print:hidden">
      <div className="mx-auto flex min-h-9 max-w-176 flex-wrap items-center justify-center gap-x-2 px-4 text-center">
        {children}
      </div>
    </div>
  );
}

function Offline() {
  const t = useT(common);
  const format = useFormat();
  const { online, syncedAt } = useSync();
  const wasOffline = useRef(false);
  useEffect(() => {
    if (online && wasOffline.current) announce(t("online"));
    wasOffline.current = !online;
  }, [online, t]);

  return (
    <div role="status">
      {!online && syncedAt && (
        <Line>
          <Icon name="offline" size={16} />
          {t("offline", { time: format.time(syncedAt) })}
        </Line>
      )}
    </div>
  );
}

function Update() {
  const t = useT(common);
  const ready = useSyncExternalStore(subscribeUpdate, updateReady, () => false);
  return (
    <div role="status">
      {ready && (
        <Line>
          {t("update")}
          <button type="button" onClick={applyUpdate} className={ACTION}>
            {t("reload")}
          </button>
        </Line>
      )}
    </div>
  );
}

function Mode() {
  const t = useT(common);
  const m = useT(messages);
  const { mode, storage } = useSync();
  const actions = useActions();
  const go = useGo();
  const url = useGroupUrl();
  // The small screen of a phone is for the task alone. A large one keeps the line, also while its code still loads.
  const isBusy = useLayout() === "mobile" && isTask(url);

  if (isBusy) return null;
  if (mode === "demo") {
    const start = () => {
      actions.startTrial();
      void go(groupsUrl());
    };
    return (
      <Line>
        {t("demo")}
        <button type="button" onClick={start} className={ACTION}>
          {t("startOwn")}
        </button>
      </Line>
    );
  }
  if (mode === "trial") {
    return (
      <Line>
        {storage === "memory" ? m("noStorage") : t("trial")}
        {session && (
          <AppLink href={loginUrl("signup")} className={ACTION}>
            {t("createAccount")}
          </AppLink>
        )}
      </Line>
    );
  }
  return null;
}

const never = () => () => {};

/** What is special about this visit, in lines above the page. */
export function OfflineLine() {
  const alive = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  // The script in the head knows whether a line will come, so that nothing jumps.
  return (
    <aside
      aria-label="Status"
      className={
        alive
          ? undefined
          : '[html[data-line="1"]_&]:min-h-9.25 lg:[html[data-line]_&]:min-h-9.25'
      }
    >
      {alive && (
        <>
          <Offline />
          <Mode />
          <Update />
        </>
      )}
    </aside>
  );
}
