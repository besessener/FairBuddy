"use client";

import { useLayoutEffect, useRef } from "react";

import { type Handlers, provide } from "./commands";

/** What the keys, the palette and the menus can do while this is on the screen. */
export function useCommands(handlers: Handlers, isBase = false): void {
  const current = useRef(handlers);
  useLayoutEffect(() => {
    current.current = handlers;
  });
  // Before anybody can see it, or a key pressed at once would be lost.
  useLayoutEffect(() => provide(() => current.current, isBase), [isBase]);
}
