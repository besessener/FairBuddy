import type { ReactNode } from "react";

import { Divide } from "./Divide";

export function EmptyState({
  mark,
  title,
  body,
  heading: Heading = "h2",
  children,
}: {
  /** An emoji in place of the ÷. */
  mark?: string;
  title: string;
  body?: string;
  /** h1 when there is nothing else on the page. */
  heading?: "h1" | "h2";
  children?: ReactNode;
}) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center px-4 py-10 text-center">
      <span aria-hidden="true" className="mb-5 text-control-border">
        {mark ? (
          <span className="text-[3rem] leading-none">{mark}</span>
        ) : (
          <Divide />
        )}
      </span>
      <Heading tabIndex={-1} className="text-title">
        {title}
      </Heading>
      {body && <p className="mt-1.5 text-body text-muted-foreground">{body}</p>}
      {children && (
        <div className="mt-6 flex w-full flex-wrap justify-center gap-3">
          {children}
        </div>
      )}
    </div>
  );
}
