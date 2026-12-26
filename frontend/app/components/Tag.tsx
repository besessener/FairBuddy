import type { ReactNode } from "react";

/** A black square with a number or a short word. The caller says it aloud, in a sentence that makes sense. */
export function Tag({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden="true"
      className={`min-w-4 rounded-[3px] bg-ink px-1 text-center text-[0.6875rem] leading-4 font-bold text-ground ${className}`}
    >
      {children}
    </span>
  );
}
