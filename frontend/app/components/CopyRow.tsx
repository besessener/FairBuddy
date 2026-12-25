"use client";

import { useEffect, useState } from "react";

import { useT } from "../hooks/i18n";
import { announce } from "../lib/announce";
import { common } from "../lib/i18n/messages";
import { showToast } from "../lib/toast";
import { Button } from "./Button";
import { messages } from "./copy/messages";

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
    <div className="flex min-h-16 flex-wrap items-center gap-x-3 py-2">
      <dl className="min-w-0 flex-[1_1_8rem]">
        <dt className="text-small text-muted-foreground">{label}</dt>
        <dd className="text-body font-medium text-balance wrap-anywhere select-all">
          {value}
        </dd>
      </dl>
      <Button
        variant="quiet"
        className="ml-auto"
        icon={copied ? "check" : "copy"}
        aria-label={copied ? undefined : t("copyLabel", { label })}
        onClick={write}
      >
        {c(copied ? "copied" : "copy")}
      </Button>
    </div>
  );
}
