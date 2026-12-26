"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useLayoutEffect, useRef } from "react";

import { hasNavigated } from "../hooks/screen";
import { getHost } from "../lib/host";

/** Moves the focus to the h1 as soon as the new page has one, unless somebody was faster and is in the page already. */
function focusTitle(): () => void {
  const main = document.getElementById("main")!;
  const before = document.activeElement;
  const isTaken = () => {
    const { activeElement: now } = document;
    return now !== before && now !== main && main.contains(now);
  };
  const focus = () => {
    if (getHost() || isTaken()) return true;
    const title = main.querySelector<HTMLElement>("h1");
    if (!title) return false;
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    return true;
  };
  if (focus()) return () => {};
  const observer = new MutationObserver(() => {
    if (focus()) observer.disconnect();
  });
  observer.observe(main, { childList: true, subtree: true });
  return () => observer.disconnect();
}

function Watcher() {
  const place = `${usePathname()} ${useSearchParams().get("g") ?? ""}`;
  // A page that the browser has loaded keeps the focus where the browser puts it.
  const loaded = useRef(hasNavigated() ? null : place);
  // With the page itself: later, the focus would jump away from where a quick hand has put it.
  useLayoutEffect(() => {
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
