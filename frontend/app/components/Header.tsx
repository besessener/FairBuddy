import type { ReactNode } from "react";

import { withBasePath } from "../lib/basePath";
import { Wordmark } from "./Wordmark";

/** The logo of the brand, always unchanged, beside the name. */
export function Brand() {
  return (
    <span className="flex items-center gap-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={withBasePath("/logo.webp")}
        alt=""
        width={48}
        height={48}
        className="size-7 flex-none"
      />
      <Wordmark />
    </span>
  );
}

/**
 * The line with the brand: above every page outside the app, and on phones above all but a group.
 * `--page` is its width, when the page below is not 44rem wide.
 */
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
      className={`sticky top-0 z-20 border-b bg-ground/90 pt-[env(safe-area-inset-top)] [backdrop-filter:blur(12px)] print:hidden ${className}`}
    >
      <div className="mx-auto flex h-14 max-w-(--page,44rem) items-center justify-between gap-3 px-(--m)">
        {children}
      </div>
    </header>
  );
}
