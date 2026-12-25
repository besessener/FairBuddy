import type { ReactNode } from "react";

/** A short heading, one sentence, one action. */
export function EmptyState({
  title,
  body,
  heading: Heading = "h2",
  children,
}: {
  title: string;
  body?: string;
  /** h1 when there is nothing else on the page. */
  heading?: "h1" | "h2";
  children?: ReactNode;
}) {
  return (
    <div className="max-w-md py-8">
      <Heading tabIndex={-1} className="text-head">
        {title}
      </Heading>
      {body && <p className="mt-1.5 text-muted">{body}</p>}
      {children && (
        <div className="mt-3 flex flex-wrap items-center gap-x-6">
          {children}
        </div>
      )}
    </div>
  );
}
