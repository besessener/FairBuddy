import type { ReactNode } from "react";

import { landingUrl } from "../lib/urls";
import { Brand, Header } from "./Header";

/** The frame of a page outside the app. `narrow` is for one that holds a form. */
export function PlainPage({
  narrow = false,
  children,
}: {
  narrow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={narrow ? "[--page:26.5rem]" : ""}>
      <Header>
        <a href={landingUrl()} className="inline-flex min-h-11 items-center">
          <Brand />
        </a>
      </Header>
      <main
        id="main"
        className="mx-auto max-w-(--page,44rem) px-(--m) py-6 md:py-12"
      >
        {children}
      </main>
    </div>
  );
}
