"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

import { hasNavigated } from "../hooks/screen";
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
  // A page that the browser has loaded keeps the focus where the browser puts it.
  const loaded = useRef(hasNavigated() ? null : place);
  useEffect(() => {
    if (loaded.current === place) return;
    loaded.current = null;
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
