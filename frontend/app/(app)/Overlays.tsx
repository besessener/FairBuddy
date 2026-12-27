"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

import { ToastHost } from "../components/ToastHost";
import { loadConflict } from "../features/entry/loadConflict";
import { readNews, useSync } from "../hooks/data";
import { useLayout } from "../hooks/screen";
import { getHost, subscribeHost } from "../lib/host";
import { getDesktop } from "../lib/layouts";
import { closeLayers } from "../lib/navigate";
import { parseGroupUrl, routeOf } from "../lib/urls";

const ConflictDialog = dynamic(loadConflict, { ssr: false });

/** One at a time, and only when nothing else is open. */
function Conflict() {
  const { queue } = useSync();
  const host = useSyncExternalStore(subscribeHost, getHost, () => null);
  const [shown, setShown] = useState<string | null>(null);
  // The latest: an older one that somebody has closed must not hide it.
  const next = queue.findLast(
    ({ state, error }) =>
      state === "failed" &&
      (error === "version_conflict" || error === "entry_deleted"),
  );
  if (next && next.id !== shown && !host) setShown(next.id);
  return next && next.id === shown ? (
    <ConflictDialog key={next.id} queueItem={next.id} />
  ) : null;
}

/** Somebody has tapped a notification while the app is open. No reload: an open editor keeps its draft, one step back. */
function useTaps() {
  const router = useRouter();
  useEffect(() => {
    // Absent without HTTPS and in some private windows.
    const workers: ServiceWorkerContainer | undefined = navigator.serviceWorker;
    const go = ({ data }: MessageEvent<{ open: string }>) => {
      const { searchParams } = new URL(data.open, location.origin);
      const group = parseGroupUrl(searchParams)?.g;
      if (group) readNews(group);
      void closeLayers().then(() => router.push(routeOf(data.open)));
    };
    workers?.addEventListener("message", go);
    return () => workers?.removeEventListener("message", go);
  }, [router]);
}

function Tools() {
  if (useLayout() !== "desktop") return null;
  const { DesktopTools } = getDesktop();
  return <DesktopTools />;
}

export function Overlays() {
  useTaps();
  return (
    <>
      <Conflict />
      <Tools />
      <ToastHost />
    </>
  );
}
