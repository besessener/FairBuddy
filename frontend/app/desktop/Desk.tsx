"use client";

import { type ReactNode, useEffect, useId } from "react";

import { IconButton } from "../components/IconButton";
import { useT } from "../hooks/i18n";
import { enterPanel } from "./focus";
import { messages } from "./messages";

/**
 * The main column and, beside it, the one thing somebody is looking at. The tick boxes and menus of the ledger hang in
 * the gutter of the main column, so it is as wide as they need.
 */
export function Desk({
  children,
  side,
  extra,
}: {
  children: ReactNode;
  side?: ReactNode;
  /** A third column on very wide screens. */
  extra?: ReactNode;
}) {
  return (
    <div className="flex print:block print:[[data-printing]~&]:hidden">
      <div className="@container/main min-w-0 flex-1 px-(--gutter) pt-5 pb-16 [--gutter:2rem] pointer-coarse:[--gutter:2.75rem] print:p-0">
        {children}
      </div>
      {side && (
        <div className="grid w-84 flex-none border-l 3xl:w-100 print:hidden">
          {side}
        </div>
      )}
      {extra && (
        <div className="hidden w-84 flex-none border-l 3xl:grid print:hidden">
          {extra}
        </div>
      )}
    </div>
  );
}

/**
 * Stays in view while the page scrolls, and scrolls by itself. The footer sticks to the window and not to the panel,
 * because the lines above the page can push the panel down.
 */
export function Panel({
  title,
  mark,
  focusKey,
  lead,
  hideTitle = false,
  onBack,
  actions,
  onClose,
  footer,
  children,
}: {
  title: string;
  /** The face of the person it is about. */
  mark?: ReactNode;
  /** The heading takes the focus when this appears or changes. */
  focusKey?: string | undefined;
  /** Above the title, flush with the edges: the slab. */
  lead?: ReactNode;
  /** The content has its own heading. */
  hideTitle?: boolean;
  onBack?: ReactNode;
  actions?: ReactNode;
  onClose?: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const t = useT(messages);
  const heading = useId();
  useEffect(() => {
    enterPanel(Boolean(focusKey));
  }, [focusKey]);
  return (
    <section
      aria-label={hideTitle ? title : undefined}
      aria-labelledby={hideTitle ? undefined : heading}
      className="contents"
    >
      <div
        data-panel
        className={`sticky top-0 h-dvh overflow-y-auto overscroll-contain [grid-area:1/1] ${footer ? "pb-28" : "pb-12"}`}
      >
        {lead && <div className="px-(--m)">{lead}</div>}
        <div className="sticky top-0 z-10 flex min-h-14 items-center gap-1 bg-ground px-2">
          {onBack}
          {mark && <span className="pl-3">{mark}</span>}
          {!hideTitle && (
            <h2
              id={heading}
              tabIndex={-1}
              className="line-clamp-2 min-w-0 flex-1 px-3 text-head wrap-break-word"
            >
              {title}
            </h2>
          )}
          <div className="ml-auto flex items-center">
            {actions}
            {onClose && (
              <IconButton
                icon="close"
                label={t("closePanel")}
                shortcut="Esc"
                onClick={onClose}
              />
            )}
          </div>
        </div>
        <div className="px-(--m) pt-1">{children}</div>
      </div>
      {footer && (
        <div className="foot sticky bottom-0 z-10 self-end border-t bg-ground [grid-area:1/1]">
          {footer}
        </div>
      )}
    </section>
  );
}
