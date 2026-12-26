"use client";

import { type ReactNode, useId, useRef, useState } from "react";

import { Icon, type IconName } from "../components/Icon";
import { menuPosition } from "../lib/position";
import { SMALL } from "./looks";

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

  /** The browser opens it; it stays invisible until it is in place, never across the edge of the column. */
  function place() {
    const popover = panel.current!;
    const { top, bottom, left, right } =
      button.current!.getBoundingClientRect();
    const column = button.current!.closest("[role=search]")!;
    const size = popover.getBoundingClientRect();
    const far = left + size.width;
    const fits = far <= column.getBoundingClientRect().right;
    const spot = menuPosition(
      { top, bottom, right: fits ? far : right },
      size,
      {
        width: innerWidth,
        height: innerHeight,
      },
    );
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
        className={`word word-icon ${SMALL} ${set ? "underline decoration-2" : "font-normal"}`}
      >
        {icon && <Icon name={icon} size={16} />}
        {label}
        <Icon name="down" size={16} />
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
        className="raised invisible fixed m-0 max-h-[calc(100dvh-1rem)] w-68 overflow-y-auto py-2"
      >
        {open && children}
      </div>
    </>
  );
}

/** One row in a panel. A tick box, or of several the one with the tick. */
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
  const isOne = type === "radio";
  return (
    <label
      className={`focus-box relative flex min-h-9 cursor-pointer items-center gap-3 px-4 has-focus-visible:-outline-offset-3 hover:bg-wash pointer-coarse:min-h-11 ${isOne && checked ? "font-medium" : ""}`}
    >
      <input
        type={type}
        name={name}
        checked={checked}
        onChange={onChange}
        className={isOne ? "sr-only" : "check size-5 outline-hidden"}
      />
      {isOne && (
        <span className="size-5 flex-none">
          {checked && <Icon name="check" />}
        </span>
      )}
      {children}
    </label>
  );
}
