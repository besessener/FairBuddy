"use client";

import type { ReactNode } from "react";

import { useT } from "../../hooks/i18n";
import { messages } from "./messages";
import type { Section as SectionId } from "./sections";

/** The heading of a section takes the focus of a row that goes away. */
export function focusHeading(id: SectionId): void {
  document.getElementById(`${id}-title`)?.focus({ preventScroll: true });
}

/** A section with its h2. The desktop links to its id. */
export function Section({
  id,
  children,
}: {
  id: SectionId;
  children: ReactNode;
}) {
  const t = useT(messages);
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-2">
      <h2
        id={`${id}-title`}
        tabIndex={-1}
        className="mb-2 text-head outline-none"
      >
        {t(id)}
      </h2>
      <div className="divide-y border-t">{children}</div>
    </section>
  );
}

/** A row: what it is, and what can be done with it. The action wraps when there is no room. */
export function Row({
  title,
  hint,
  mark,
  children,
}: {
  title: ReactNode;
  hint?: ReactNode;
  mark?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-15 flex-wrap items-center gap-x-3 gap-y-1 py-3 [&>.word]:justify-end">
      {mark}
      <div className="min-w-0 flex-[1_1_7rem]">
        <p className="font-medium wrap-anywhere">{title}</p>
        {hint && <p className="text-meta wrap-anywhere text-muted">{hint}</p>}
      </div>
      {children}
    </div>
  );
}
