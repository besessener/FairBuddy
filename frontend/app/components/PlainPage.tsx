import type { ReactNode } from "react";

import { landingUrl } from "../lib/urls";
import { Brand, Header } from "./Header";

/** The frame of a page outside the app: privacy and 404. */
export function PlainPage({ children }: { children: ReactNode }) {
  return (
    <>
      <Header>
        <a
          href={landingUrl()}
          className="inline-flex min-h-11 items-center rounded-control"
        >
          <Brand />
        </a>
      </Header>
      <main id="main" className="mx-auto max-w-176 px-4 py-8 lg:px-6">
        {children}
      </main>
    </>
  );
}
