"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";

import { ToastHost } from "../components/ToastHost";
import { useSync } from "../hooks/data";
import { useLayout } from "../hooks/screen";
import { getHost, subscribeHost } from "../lib/host";
import { getDesktop } from "../lib/layouts";

const ConflictDialog = dynamic(
  () =>
    import("../features/entry/ConflictDialog").then(
      (module) => module.ConflictDialog,
    ),
  { ssr: false },
);

/** One at a time, and only when nothing else is open. */
function Conflict() {
  const { queue } = useSync();
  const host = useSyncExternalStore(subscribeHost, getHost, () => null);
  const [shown, setShown] = useState<string | null>(null);
  const next = queue.find(
    ({ state, error }) =>
      state === "failed" &&
      (error === "version_conflict" || error === "entry_deleted"),
  );
  if (next && next.id !== shown && !host) setShown(next.id);
  return next && next.id === shown ? (
    <ConflictDialog key={next.id} queueItem={next.id} />
  ) : null;
}

function Tools() {
  if (useLayout() !== "desktop") return null;
  const { DesktopTools } = getDesktop();
  return <DesktopTools />;
}

export function Overlays() {
  return (
    <>
      <Conflict />
      <Tools />
      <ToastHost />
    </>
  );
}
