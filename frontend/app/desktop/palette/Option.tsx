"use client";

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
} from "react";

import type { Item } from "./useAdd";

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-tag border border-control-border px-1.5 py-0.5 text-label">
      {children}
    </kbd>
  );
}

export function Option({
  id,
  item,
  isActive,
}: {
  id: string;
  item: Item;
  isActive: boolean;
}) {
  return (
    <li
      id={id}
      role="option"
      aria-selected={isActive}
      aria-disabled={!item.run && item.line === undefined ? true : undefined}
      data-key={item.key}
      className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-control px-3 py-1.5 ${isActive ? "bg-muted shadow-[inset_3px_0_0_var(--foreground)]" : ""}`}
    >
      <span
        aria-hidden="true"
        className="grid size-9 flex-none place-items-center text-[1.125rem] leading-none"
      >
        {item.mark}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[0.9375rem] font-medium">
          {item.label}
        </span>
        {item.detail && (
          <span className="block truncate text-small text-muted-foreground">
            {item.detail}
          </span>
        )}
      </span>
      {item.keys && <Key>{item.keys}</Key>}
    </li>
  );
}

/** A click on an option leaves the focus in the text field. */
export function useOptionClicks(
  list: RefObject<HTMLElement | null>,
  items: Item[],
  choose: (item: Item | undefined) => void,
): void {
  const onClick = useEffectEvent((event: Event) => {
    const option = (event.target as Element).closest<HTMLElement>("[data-key]");
    choose(items.find(({ key }) => key === option?.dataset.key));
  });
  useEffect(() => {
    const element = list.current!;
    const keepFocus = (event: Event) => event.preventDefault();
    const click = (event: Event) => onClick(event);
    element.addEventListener("mousedown", keepFocus);
    element.addEventListener("click", click);
    return () => {
      element.removeEventListener("mousedown", keepFocus);
      element.removeEventListener("click", click);
    };
  }, [list]);
}
