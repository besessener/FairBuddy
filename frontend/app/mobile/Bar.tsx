"use client";

import type { ReactNode } from "react";

import { IconButton } from "../components/IconButton";
import { useT } from "../hooks/i18n";
import { useOverlayFocus } from "../hooks/screen";
import { common } from "../lib/i18n/messages";

/** Stays at the top while the screen scrolls. Without a title, the screen has its own heading below. */
export function Bar({
  title,
  onBack,
  children,
}: {
  title?: string;
  onBack: () => void;
  children?: ReactNode;
}) {
  const t = useT(common);
  const focus = useOverlayFocus();
  return (
    <div className="sticky top-0 z-10 -mx-4 flex min-h-14 items-center gap-1 bg-background px-1 pt-[env(safe-area-inset-top)] md:-mx-6 md:px-3 print:hidden">
      <IconButton icon="back" label={t("back")} onClick={onBack} />
      {title ? (
        <h1
          ref={focus}
          tabIndex={-1}
          className="min-w-0 flex-1 text-title wrap-anywhere hyphens-auto"
        >
          {title}
        </h1>
      ) : (
        <span className="flex-1" />
      )}
      {children}
    </div>
  );
}
