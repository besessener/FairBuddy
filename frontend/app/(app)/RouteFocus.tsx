"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

import { getHost } from "../lib/host";

/** Moves the focus to the h1 as soon as the new page has one. */
function focusTitle(): () => void {
  const focus = () => {
    if (getHost()) return true;
    const title = document.querySelector<HTMLElement>("main h1");
    if (!title) return false;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    return true;
  };
  if (focus()) return () => {};
  const observer = new MutationObserver(() => {
    if (focus()) observer.disconnect();
  });
  observer.observe(document.getElementById("main")!, {
    childList: true,
    subtree: true,
  });
  return () => observer.disconnect();
}

function Watcher() {
  const place = `${usePathname()} ${useSearchParams().get("g") ?? ""}`;
  const last = useRef(place);
  useEffect(() => {
    // The first page keeps the focus where the browser puts it.
    if (last.current === place) return;
    last.current = place;
    return focusTitle();
  }, [place]);
  return null;
}

export function RouteFocus() {
  return (
    <Suspense>
      <Watcher />
    </Suspense>
  );
}
