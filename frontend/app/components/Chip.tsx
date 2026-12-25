"use client";

import type { ReactNode } from "react";

import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { Icon, type IconName } from "./Icon";

export function Chip({
  children,
  icon,
  set = false,
  onClick,
  onRemove,
  removeLabel,
}: {
  children: ReactNode;
  icon?: IconName;
  /** Holds a value, so it is filled. */
  set?: boolean;
  onClick?: () => void;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const t = useT(common);
  const look = `chip whitespace-nowrap ${set ? "chip-set" : ""}`;
  const content = (
    <>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </>
  );
  const main = onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={onRemove ? "flex items-center gap-1.5 self-stretch" : look}
    >
      {content}
    </button>
  ) : (
    content
  );

  if (!onRemove) {
    return onClick ? (
      main
    ) : (
      <span className={`${look} cursor-default`}>{main}</span>
    );
  }
  return (
    <span className={`${look} cursor-default py-0 pr-0`}>
      {main}
      <button
        type="button"
        onClick={onRemove}
        aria-label={removeLabel ?? t("remove")}
        title={removeLabel ?? t("remove")}
        className="grid size-11 place-items-center rounded-full"
      >
        <Icon name="close" size={16} />
      </button>
    </span>
  );
}
