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
  /** h1 when there is nothing else on the page, which then gives the room above. */
  heading?: "h1" | "h2";
  children?: ReactNode;
}) {
  const isPage = Heading === "h1";
  return (
    <div className={`max-w-md ${isPage ? "pb-8" : "py-8"}`}>
      <Heading tabIndex={-1} className={isPage ? "text-title" : "text-head"}>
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
