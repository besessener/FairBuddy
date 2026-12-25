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
  slab,
  children,
}: {
  title?: string;
  /** Named below the title: other pages of the app have the same titles. */
  group?: Group;
  onBack: () => void;
  /** Without a title: the slab of the page in short, once it has scrolled away. The whole bar takes its colour. */
  slab?: ReactNode;
  children?: ReactNode;
}) {
  const t = useT(common);
  const focus = useOverlayFocus();
  return (
    <div
      className={`bleed sticky top-0 z-10 flex min-h-14 items-center gap-1 ${slab ? "bg-accent *:[button]:text-on *:[button]:outline-on *:[button]:[--wash:transparent]" : "bg-ground"} px-[calc(var(--m)-0.75rem)] pt-[env(safe-area-inset-top)] print:hidden`}
    >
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
          <h1 ref={focus} tabIndex={-1} className="text-head">
            {title}
          </h1>
          {group && (
            <p className="text-meta text-muted">
              {group.emoji} {group.name}
            </p>
          )}
        </div>
      ) : (
        <span className="min-w-0 flex-1">{slab}</span>
      )}
      {children}
    </div>
  );
}
