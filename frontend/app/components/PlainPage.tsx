import type { ReactNode } from "react";

import { landingUrl } from "../lib/urls";
import { Brand, Header } from "./Header";

/** The frame of a page outside the app: privacy and 404. */
export function PlainPage({ children }: { children: ReactNode }) {
  return (
    <>
      <Header>
        <a href={landingUrl()} className="inline-flex min-h-11 items-center">
          <Brand />
        </a>
      </Header>
      <main id="main" className="mx-auto max-w-176 px-(--m) py-6 md:py-12">
        {children}
      </main>
    </>
  );
}
