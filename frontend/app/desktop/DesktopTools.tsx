"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useAppState } from "../hooks/data";
import { useGo, useGroupUrl } from "../hooks/screen";
import { sortGroups } from "../lib/groupList";
import { getHost } from "../lib/host";
import { inField, shortcutOf } from "../lib/keys";
import { onOpenPalette } from "../lib/palette";
import { getPrefs, toggleNav } from "../lib/prefs";
import { activityUrl, friendUrl, groupsUrl, groupUrl } from "../lib/urls";
import { run } from "./commands";
import { expectField, keepKey } from "./early";
import { createKeymap } from "./keymap";
import { PictureDrop } from "./PictureDrop";
import { useCommands } from "./useCommands";
import { onDemand } from "./onDemand";
import { loadPalette, loadShortcuts, preload } from "./preload";

const Palette = onDemand(() => loadPalette().then((module) => module.Palette));
const Shortcuts = onDemand(() =>
  loadShortcuts().then((module) => module.Shortcuts),
);

/** A menu or a filter closes by itself with Escape. */
const hasOpenMenu = () =>
  document.querySelector("[popover=auto]:popover-open") !== null;

/** The one place that listens to keys. */
function useKeys() {
  const keymap = useRef(createKeymap());
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || getHost() || hasOpenMenu()) return;
    const name = shortcutOf(event);
    if (!name) return;
    const { target, timeStamp: at } = event;
    if (!inField(target) && !/mod/.test(name) && keepKey(event.key, at)) {
      return event.preventDefault();
    }
    const command = keymap.current(name, {
      field: inField(target),
      ledger: Boolean((target as Element).closest?.("[data-ledger]")),
      keys: getPrefs().keys,
      at,
    });
    if (!command || !run(command)) return;
    event.preventDefault();
    // The field of an editor that was open already has the focus by now.
    const isThere = command === "new" && inField(document.activeElement);
    if ((command === "palette" || command === "new") && !isThere) {
      expectField(at);
    }
  });
  useLayoutEffect(() => {
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}

export function DesktopTools() {
  const go = useGo();
  const url = useGroupUrl();
  const groups = useAppState((state) => state.groups);
  const [open, setOpen] = useState<"palette" | "help" | null>(null);
  const { active } = sortGroups(Object.values(groups));
  const to = (url: string) => () => void go(url);

  useKeys();
  useEffect(() => onOpenPalette(() => setOpen("palette")), []);
  useEffect(preload, []);
  const always = {
    palette: () => setOpen("palette"),
    help: () => setOpen("help"),
    sidebar: toggleNav,
    new: to(groupsUrl({ newEntry: true })),
    home: to(groupsUrl()),
    activity: to(activityUrl()),
    friends: to(friendUrl()),
    ...Object.fromEntries(
      active
        .slice(0, 9)
        .map(({ id }, index) => [`group${index + 1}`, to(groupUrl({ g: id }))]),
    ),
  };
  useCommands(always, true);

  const close = () => setOpen(null);
  return (
    <>
      <PictureDrop url={url} />
      {open === "palette" && <Palette onClose={close} />}
      {open === "help" && <Shortcuts onClose={close} />}
    </>
  );
}
