"use client";

import type { ReactNode } from "react";

import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { AppLink } from "./AppLink";
import { Icon } from "./Icon";

/** The bar of a screen with its h1, which takes the focus after navigation. */
export function PageBar({
  title,
  mark,
  backHref,
  actions,
}: {
  title: string;
  /** The face of the person the screen is about. */
  mark?: ReactNode;
  backHref?: string;
  actions?: ReactNode;
}) {
  const t = useT(common);
  return (
    <div
      className={`flex min-h-14 items-center gap-1 ${backHref ? "" : "flex-wrap max-lg:min-h-17 max-lg:pt-3"}`}
    >
      {backHref && (
        <AppLink
          href={backHref}
          aria-label={t("back")}
          title={t("back")}
          className="icon-button -ml-3"
        >
          <Icon name="back" />
        </AppLink>
      )}
      {mark}
      <h1
        tabIndex={-1}
        className={`min-w-0 flex-auto py-1 wrap-anywhere hyphens-auto ${mark ? "pl-2" : ""} ${backHref ? "text-head" : "text-title"}`}
      >
        {title}
      </h1>
      {actions && (
        <div className="-mr-[min(0.75rem,var(--m))] ml-auto flex items-center">
          {actions}
        </div>
      )}
    </div>
  );
}
