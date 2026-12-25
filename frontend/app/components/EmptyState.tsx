import type { ReactNode } from "react";

import { Divide } from "./Divide";

export function EmptyState({
  mark,
  title,
  body,
  children,
}: {
  /** An emoji in place of the ÷. */
  mark?: string;
  title: string;
  body?: string;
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
      <h2 className="text-title">{title}</h2>
      {body && <p className="mt-1.5 text-body text-muted-foreground">{body}</p>}
      {children && (
        <div className="mt-6 flex w-full flex-wrap justify-center gap-3">
          {children}
        </div>
      )}
    </div>
  );
}
