"use client";

import {
  type ComponentProps,
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useRef,
  useState,
} from "react";

import { AppLink } from "../../components/AppLink";
import { Icon, type IconName } from "../../components/Icon";
import { useIsZoomed } from "../../hooks/media";
import { haptic } from "../../lib/prefs";
import { type Point, type Side, Swipe } from "./swipe";

const MOVE_MS = 200;

const pointOf = (event: Pick<PointerEvent, "clientX" | "clientY">): Point => ({
  x: event.clientX,
  y: event.clientY,
});

interface Action {
  icon: IconName;
  colour: string;
  act: () => void;
  /** The row goes. Otherwise it comes back, because something is asked or opened. */
  leaves?: boolean;
}

/**
 * A row that leads somewhere, and that a finger can push aside: to the right for what is harmless, to the left for what
 * ends something. Only a shortcut: both have to be somewhere else too, for a mouse, a keyboard and a screen reader.
 */
export function SwipeRow({
  right,
  left,
  className = "",
  linkClass,
  ...link
}: {
  right?: Action | undefined;
  left: Action;
  linkClass: string;
} & Omit<ComponentProps<typeof AppLink>, "ref">) {
  const row = useRef<HTMLAnchorElement>(null);
  const gesture = useRef<AbortController>(null);
  const wasSwiped = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const isZoomed = useIsZoomed();
  const [side, setSide] = useState<Side | null>(null);
  const [isFar, setIsFar] = useState(false);

  const place = (translate: string, isSliding: boolean) => {
    if (!row.current) return;
    const { style } = row.current;
    style.transition = isSliding ? `translate ${MOVE_MS}ms ease-out` : "none";
    style.translate = translate;
  };
  const putBack = () => {
    place("0", true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setSide(null);
      // A browser that makes a click of the swipe has done so by now.
      wasSwiped.current = false;
    }, MOVE_MS);
  };
  useEffect(
    () => () => {
      gesture.current?.abort();
      clearTimeout(timer.current);
      // What it opens can hide the list before the row is back, and the list wakes up as it was.
      place("0", false);
      setSide(null);
      wasSwiped.current = false;
    },
    [],
  );

  const onDown = (event: ReactPointerEvent) => {
    // A mouse drags links.
    if (!event.isPrimary || event.pointerType === "mouse" || isZoomed) return;
    const swipe = new Swipe(pointOf(event), row.current!.offsetWidth, {
      right: Boolean(right),
      left: true,
    });
    let wasFar = false;
    wasSwiped.current = false;

    const onMove = (event: PointerEvent) => {
      const by = event.isPrimary ? swipe.move(pointOf(event)) : null;
      if (by === null) return;
      clearTimeout(timer.current);
      wasSwiped.current = true;
      place(`${by}px`, false);
      setSide(by > 0 ? "right" : "left");
      // Felt and seen: from here on letting go does it.
      const isFar = swipe.end !== null;
      if (isFar && !wasFar) haptic("tap");
      wasFar = isFar;
      setIsFar(isFar);
    };
    const onCancel = () => {
      gesture.current?.abort();
      if (wasSwiped.current) putBack();
    };
    const onUp = () => {
      const { end } = swipe;
      const action = end === "right" ? right : left;
      if (!end || !action) return onCancel();
      gesture.current?.abort();
      if (!action.leaves) {
        putBack();
        return action.act();
      }
      place(end === "right" ? "100%" : "-100%", true);
      // Not cleared when the row goes: what somebody has done, happens.
      setTimeout(() => {
        action.act();
        // It is still here if that was not possible.
        putBack();
      }, MOVE_MS);
    };

    gesture.current?.abort();
    gesture.current = new AbortController();
    const { signal } = gesture.current;
    // Not on the row: when the list changes its order, the browser forgets that the finger began there.
    addEventListener("pointermove", onMove, { signal });
    addEventListener("pointerup", onUp, { signal });
    addEventListener("pointercancel", onCancel, { signal });
    // A second finger is there to zoom.
    addEventListener("pointerdown", (event) => event.isPrimary || onCancel(), {
      signal,
    });
  };

  const behind = side === "right" ? right : left;
  return (
    <li className={`relative ${className}`}>
      {side && behind && (
        <span
          aria-hidden="true"
          className={`absolute inset-0 bleed flex items-center px-(--m) text-ground ${behind.colour} ${side === "left" ? "justify-end" : ""}`}
        >
          <span
            style={{ transition: "scale 150ms", scale: isFar ? "1.3" : "1" }}
          >
            <Icon name={behind.icon} size={24} />
          </span>
        </span>
      )}
      <AppLink
        {...link}
        ref={row}
        onPointerDown={onDown}
        onClick={(event) => {
          if (wasSwiped.current) event.preventDefault();
        }}
        className={`relative bleed flex px-(--m) focus-visible:-outline-offset-3 active:bg-wash ${side ? "bg-ground" : ""} ${isZoomed ? "" : "[touch-action:pan-y_pinch-zoom]"} ${linkClass}`}
      />
    </li>
  );
}
