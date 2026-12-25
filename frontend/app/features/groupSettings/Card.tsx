import type { ReactNode } from "react";

/** A part of the page with its heading, and what can be added to it. */
export function Card({
  id,
  title,
  hideTitle = false,
  actions,
  children,
}: {
  id: string;
  title: string;
  /** What stands there says it already. */
  hideTitle?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <div
        className={
          hideTitle ? "sr-only" : "flex min-h-11 flex-wrap items-center gap-x-5"
        }
      >
        <h2 id={id} className="mr-auto text-head">
          {title}
        </h2>
        {actions}
      </div>
      <div className="divide-y">{children}</div>
    </section>
  );
}
