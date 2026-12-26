"use client";

import { type ReactNode, useEffect, useId } from "react";

import { IconButton } from "../components/IconButton";
import { useT } from "../hooks/i18n";
import { enterPanel } from "./focus";
import { messages } from "./messages";

/**
 * The main column and, beside it, the one thing somebody is looking at. That comes first in the page, or the keyboard
 * would reach the next step only after the whole ledger. The tick boxes and menus of the ledger hang in the gutter of
 * the main column, so it is as wide as they need.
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
    <div className="flex flex-1 print:block print:[[data-printing]~&]:hidden">
      {side && (
        <div className="order-2 grid w-84 flex-none border-l 3xl:w-100 print:hidden">
          {side}
        </div>
      )}
      {extra && (
        <div className="order-3 hidden w-84 flex-none border-l 3xl:grid print:hidden">
          {extra}
        </div>
      )}
      <div className="@container/main order-1 min-w-0 flex-1 px-(--gutter) pt-5 pb-16 [--gutter:2rem] pointer-coarse:[--gutter:2.75rem] print:p-0">
        {children}
      </div>
    </div>
  );
}

/** Where I stand, flush with the top. Without a slab its first line stands beside the title of the page. */
export function Lead({ children }: { children: ReactNode }) {
  return <div className="px-(--m) [&:not(:has(.slab))]:pt-4.5">{children}</div>;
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
  // The slab is a step of its own and no part of what stands below the title.
  const [Whole, Part] = lead
    ? (["div", "section"] as const)
    : (["section", "div"] as const);
  const name = hideTitle
    ? { "aria-label": title }
    : { "aria-labelledby": heading };
  return (
    <Whole {...(!lead && name)} className="contents">
      <div
        data-panel
        className={`sticky top-0 max-h-dvh overflow-y-auto overscroll-contain [grid-area:1/1] ${footer ? "pb-28" : "pb-12"}`}
      >
        {lead && <Lead>{lead}</Lead>}
        <Part {...(lead && name)}>
          <div
            className={`sticky top-0 z-10 flex items-center gap-1 bg-ground px-2 ${lead ? "pt-6 pb-3" : "mt-5 min-h-14"}`}
          >
            {onBack}
            {mark && <span className="pl-3">{mark}</span>}
            {!hideTitle && (
              <h2
                id={heading}
                tabIndex={-1}
                className="line-clamp-2 min-w-0 flex-1 px-3 text-head"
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
          <div className={`px-(--m) ${lead ? "" : "pt-1"}`}>{children}</div>
        </Part>
      </div>
      {footer && (
        <div className="foot sticky bottom-0 z-10 self-end border-t bg-ground [grid-area:1/1]">
          {footer}
        </div>
      )}
    </Whole>
  );
}
