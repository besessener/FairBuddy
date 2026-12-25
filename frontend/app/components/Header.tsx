import type { ReactNode } from "react";

import { withBasePath } from "../lib/basePath";
import { Wordmark } from "./Wordmark";

/** The logo is decoration beside the name. */
export function Brand() {
  return (
    <span className="flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={withBasePath("/logo.webp")}
        alt=""
        width={24}
        height={24}
        className="size-6 flex-none"
      />
      <Wordmark />
    </span>
  );
}

export function Header({
  className = "",
  children,
}: {
  className?: string;
  /** The link with the `Brand`, then what belongs on the right. */
  children: ReactNode;
}) {
  return (
    <header
      className={`sticky top-0 z-20 border-b bg-background/90 pt-[env(safe-area-inset-top)] [backdrop-filter:blur(12px)] print:hidden ${className}`}
    >
      <div className="mx-auto flex h-14 max-w-176 items-center justify-between gap-3 px-4 lg:px-6">
        {children}
      </div>
    </header>
  );
}
