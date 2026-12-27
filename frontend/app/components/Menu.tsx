"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";

import { menuPosition } from "../lib/position";
import { AppLink } from "./AppLink";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";

const STEPS: Record<string, (index: number, last: number) => number> = {
  ArrowDown: (index, last) => (index === last ? 0 : index + 1),
  ArrowUp: (index, last) => (index === 0 ? last : index - 1),
  Home: () => 0,
  End: (_, last) => last,
};

export function Menu({
  label,
  icon = "more",
  items,
}: {
  label: string;
  icon?: IconName;
  items: {
    label: string;
    icon?: IconName;
    href?: string;
    onSelect?: () => void;
    danger?: boolean;
  }[];
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  const options = () => [
    ...menu.current!.querySelectorAll<HTMLElement>("[role=menuitem]"),
  ];
  const close = () => menu.current!.hidePopover();

  /** The browser opens it; it stays invisible until it is in place. */
  function onToggle(next: boolean) {
    const popover = menu.current!;
    setOpen(next);
    popover.style.visibility = next ? "visible" : "hidden";
    if (!next) return;
    const { top, left } = menuPosition(
      button.current!.getBoundingClientRect(),
      popover.getBoundingClientRect(),
      { width: innerWidth, height: innerHeight },
    );
    popover.style.top = `${top}px`;
    popover.style.left = `${left}px`;
    options()[0]!.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Tab") return close();
    const list = options();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const step = STEPS[event.key];
    const target = step
      ? list[step(index, list.length - 1)]
      : [...list.slice(index + 1), ...list].find((option) =>
          option.textContent.toLowerCase().startsWith(event.key.toLowerCase()),
        );
    if (!target || event.key === " ") return;
    event.preventDefault();
    target.focus();
  }

  return (
    <>
      <IconButton
        ref={button}
        icon={icon}
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        popoverTarget={id}
      />
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="menu"
        tabIndex={-1}
        aria-label={label}
        onKeyDown={onKeyDown}
        onToggle={(event) => onToggle(event.newState === "open")}
        className="raised invisible fixed m-0 max-w-[calc(100vw-1rem)] min-w-[min(14rem,calc(100vw-1rem))] py-1"
      >
        {items.map((item) => {
          const shared = {
            role: "menuitem",
            tabIndex: -1,
            className: `flex min-h-12 w-full items-center gap-3 px-4 text-left hover:bg-wash focus-visible:-outline-offset-3 pointer-fine:min-h-9 ${item.danger ? "text-error" : ""}`,
            onClick: () => {
              close();
              item.onSelect?.();
            },
            children: (
              <>
                {item.icon ? (
                  <Icon name={item.icon} />
                ) : (
                  <span className="size-5 flex-none" />
                )}
                <span className="min-w-0 wrap-anywhere">{item.label}</span>
              </>
            ),
          };
          return item.href ? (
            <AppLink key={item.label} href={item.href} {...shared} />
          ) : (
            <button key={item.label} type="button" {...shared} />
          );
        })}
      </div>
    </>
  );
}
