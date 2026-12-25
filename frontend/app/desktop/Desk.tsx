"use client";

import { type ReactNode, useEffect, useId } from "react";

import { IconButton } from "../components/IconButton";
import { useT } from "../hooks/i18n";
import { enterPanel } from "./focus";
import { messages } from "./messages";

/** The main column and, beside it, the one thing somebody is looking at. */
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
      <div className="@container/main min-w-0 flex-1 px-6 pt-4 pb-16 print:p-0">
        {children}
      </div>
      {side && (
        <div className="grid w-88 flex-none border-l xl:w-100 3xl:w-110 print:hidden">
          {side}
        </div>
      )}
      {extra && (
        <div className="hidden w-80 flex-none border-l 3xl:grid print:hidden">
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
  focusKey,
  hideTitle = false,
  onBack,
  actions,
  onClose,
  footer,
  children,
}: {
  title: string;
  /** The heading takes the focus when this appears or changes. */
  focusKey?: string | undefined;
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
        <div className="sticky top-0 z-10 flex min-h-14 items-center gap-1 bg-background/95 px-4">
          {onBack}
          {!hideTitle && (
            <h2
              id={heading}
              tabIndex={-1}
              className="min-w-0 flex-1 truncate px-2 text-title"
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
        <div className="px-6 pt-1">{children}</div>
      </div>
      {footer && (
        <div className="sticky bottom-0 z-10 self-end border-t bg-background px-6 py-3 [grid-area:1/1]">
          {footer}
        </div>
      )}
    </section>
  );
}
