"use client";

import {
  type ReactNode,
  type RefObject,
  useEffect,
  useEffectEvent,
} from "react";

import { Glyph } from "../../components/Glyph";
import type { Item } from "./useAdd";

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex items-center gap-1 text-meta font-medium text-ink">
      {children}
    </kbd>
  );
}

/** The key itself: the font has no sign for it. */
export function Enter() {
  return <Glyph path="M20 6v8H5M9.5 9.5 5 14l4.5 4.5" size={16} />;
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
      className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 py-1.5 ${isActive ? "bg-wash mark-left" : ""}`}
    >
      <span
        aria-hidden="true"
        className="grid size-7 flex-none place-items-center text-[1.125rem] leading-none"
      >
        {item.mark}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {item.title ? (
            <>
              <span className="sr-only">{item.label}</span>
              <span aria-hidden="true">{item.title}</span>
            </>
          ) : (
            item.label
          )}
        </span>
        {item.detail && (
          <span className="block truncate text-meta text-muted">
            {item.detail}
          </span>
        )}
      </span>
      {item.amount && (
        <span
          aria-hidden={item.title ? true : undefined}
          className="flex-none font-medium figures"
        >
          {item.amount}
        </span>
      )}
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
