"use client";

import { type ReactNode, useId, useRef, useState } from "react";

import { Icon, type IconName } from "../components/Icon";
import { menuPosition } from "../lib/position";
import { TOOL, TOOL_SET } from "./looks";

/** A button that opens a small panel with controls. Escape and a click elsewhere close it. */
export function Popover({
  label,
  icon,
  set = false,
  children,
}: {
  label: string;
  icon?: IconName;
  /** Something in it is chosen, so the button is filled. */
  set?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  /** The browser opens it; it stays invisible until it is in place. */
  function place() {
    const popover = panel.current!;
    const { top, bottom, left } = button.current!.getBoundingClientRect();
    const size = popover.getBoundingClientRect();
    const spot = menuPosition({ top, bottom, right: left + size.width }, size, {
      width: innerWidth,
      height: innerHeight,
    });
    popover.style.top = `${spot.top}px`;
    popover.style.left = `${spot.left}px`;
    popover.style.visibility = "visible";
    popover
      .querySelector<HTMLElement>("input:checked, input, select, button")
      ?.focus();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={`${TOOL} ${set ? TOOL_SET : ""}`}
      >
        {icon && <Icon name={icon} size={16} />}
        {label}
        <span className="hidden text-muted-foreground @min-[39rem]/main:block">
          <Icon name="down" size={16} />
        </span>
      </button>
      <div
        ref={(node) => {
          panel.current = node;
        }}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={label}
        onToggle={(event) => {
          const next = event.newState === "open";
          setOpen(next);
          if (next) requestAnimationFrame(place);
          else panel.current!.style.visibility = "hidden";
        }}
        className="invisible fixed m-0 max-h-[calc(100dvh-1rem)] w-64 overflow-y-auto rounded-card border bg-card p-2 text-foreground card-lift"
      >
        {open && children}
      </div>
    </>
  );
}

/** One row in a panel: a check or radio button with its name. */
export function Choice({
  type,
  name,
  checked,
  onChange,
  children,
}: {
  type: "checkbox" | "radio";
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-control px-2 text-small hover:bg-muted pointer-coarse:min-h-11">
      <input
        type={type}
        name={name}
        checked={checked}
        onChange={onChange}
        className="check size-5"
      />
      {children}
    </label>
  );
}
