"use client";

import { useEffect, useState } from "react";

import { useT } from "../hooks/i18n";
import { announce } from "../lib/announce";
import { common } from "../lib/i18n/messages";
import { showToast } from "../lib/toast";
import { messages } from "./copy/messages";
import { IconButton } from "./IconButton";

export function CopyRow({
  label,
  value,
  copy = value,
  onCopy,
}: {
  label: string;
  value: string;
  /** What is copied, if it differs from what is shown. */
  copy?: string;
  onCopy?: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const write = async () => {
    try {
      await navigator.clipboard.writeText(copy);
      setCopied(true);
      announce(c("copied"));
      onCopy?.();
    } catch {
      showToast({ text: t("copyFailed"), tone: "error" });
    }
  };

  return (
    <div className="flex min-h-15 items-center gap-3 py-2">
      <dl className="min-w-0 flex-1">
        <dt className="text-meta text-muted">{label}</dt>
        <dd className="wrap-anywhere select-all">{value}</dd>
      </dl>
      <IconButton
        className="-mr-[min(0.75rem,var(--m))]"
        icon={copied ? "check" : "copy"}
        label={copied ? c("copied") : t("copyLabel", { label })}
        onClick={write}
      />
    </div>
  );
}
