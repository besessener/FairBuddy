import type { ReactNode } from "react";

import { withBasePath } from "../lib/basePath";
import { Wordmark } from "./Wordmark";

/** The logo of the brand, always unchanged, beside the name. */
export function Brand({ size = "small" }: { size?: "small" | "large" }) {
  return (
    <span
      className={`flex items-center font-bold tracking-[-0.03em] ${size === "small" ? "gap-2 text-[1.25rem]" : "gap-3 text-[min(2rem,10vw)]"}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={withBasePath("/logo.webp")}
        alt=""
        width={48}
        height={48}
        className={`flex-none ${size === "small" ? "size-7" : "size-12"}`}
      />
      <Wordmark size={size} />
    </span>
  );
}

/** The line with the brand: above every page outside the app, and on phones above all but a group. */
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
      className={`sticky top-0 z-20 border-b bg-ground/90 pt-[env(safe-area-inset-top)] backdrop-blur-md print:hidden ${className}`}
    >
      <div className="mx-auto flex h-14 max-w-176 items-center justify-between gap-3 px-(--m)">
        {children}
      </div>
    </header>
  );
}
