import type { ReactNode } from "react";

/** A part of the page with its heading. */
export function Card({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="mb-2 text-head">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A row that opens a dialog or starts something. */
export const ROW =
  "flex min-h-14 w-full items-center gap-3 py-2 text-left hover:bg-wash focus-visible:-outline-offset-3";
