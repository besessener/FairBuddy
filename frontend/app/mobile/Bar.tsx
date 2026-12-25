"use client";

import type { ReactNode } from "react";

import { IconButton } from "../components/IconButton";
import { useT } from "../hooks/i18n";
import { useOverlayFocus } from "../hooks/screen";
import type { Group } from "../lib/client";
import { common } from "../lib/i18n/messages";
import { passToast } from "../lib/toast";

/** Stays at the top while the screen scrolls. Without a title, the screen has its own heading below. */
export function Bar({
  title,
  group,
  onBack,
  children,
}: {
  title?: string;
  /** Named below the title: other pages of the app have the same titles. */
  group?: Group;
  onBack: () => void;
  children?: ReactNode;
}) {
  const t = useT(common);
  const focus = useOverlayFocus();
  return (
    <div className="sticky top-0 z-10 -mx-4 flex min-h-14 items-center gap-1 bg-background px-1 pt-[env(safe-area-inset-top)] md:-mx-6 md:px-3 print:hidden">
      <IconButton
        icon="back"
        label={t("back")}
        onClick={() => {
          passToast();
          onBack();
        }}
      />
      {title ? (
        <div className="min-w-0 flex-1 py-1.5 wrap-anywhere hyphens-auto">
          <h1 ref={focus} tabIndex={-1} className="text-title">
            {title}
          </h1>
          {group && (
            <p className="text-small leading-4 text-muted-foreground">
              {group.emoji} {group.name}
            </p>
          )}
        </div>
      ) : (
        <span className="flex-1" />
      )}
      {children}
    </div>
  );
}
