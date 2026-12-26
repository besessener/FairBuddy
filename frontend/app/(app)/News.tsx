"use client";

import { Tag } from "../components/Tag";
import { useAppState } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { newsOf } from "../lib/groupList";
import { messages } from "./messages";

/** How much others did since I last looked, on the way to Activity. */
export function News({ className }: { className: string }) {
  const t = useT(messages);
  const count = useAppState(({ groups }) => newsOf(groups));
  if (count === 0) return null;
  return (
    <>
      <Tag className={className}>{count > 9 ? "9+" : count}</Tag>
      <span className="sr-only">{t("news", { count })}</span>
    </>
  );
}
