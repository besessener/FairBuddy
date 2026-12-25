import type { ReactNode } from "react";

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
    <section
      aria-labelledby={id}
      className="rounded-card bg-card p-4 card-lift md:p-5"
    >
      <h2 id={id} className="mb-3 text-title">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A row that opens a dialog or starts something. */
export const ROW =
  "pressable flex min-h-14 w-full items-center gap-3 rounded-control py-2 text-left text-body";
