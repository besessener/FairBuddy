"use client";

import type { ReactNode } from "react";

import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { AppLink } from "./AppLink";
import { Icon } from "./Icon";

/** The bar of a screen with its h1, which takes the focus after navigation. */
export function PageBar({
  title,
  backHref,
  actions,
}: {
  title: string;
  backHref?: string;
  actions?: ReactNode;
}) {
  const t = useT(common);
  return (
    <div className="flex min-h-14 items-center gap-1 pt-[env(safe-area-inset-top)]">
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
      <h1
        tabIndex={-1}
        className={`min-w-0 flex-1 py-1 wrap-anywhere hyphens-auto ${backHref ? "text-head" : "text-title"}`}
      >
        {title}
      </h1>
      {actions && <div className="-mr-3 flex items-center">{actions}</div>}
    </div>
  );
}
