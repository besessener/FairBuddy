import type { ReactNode } from "react";

import { OfflineLine } from "../components/OfflineLine";
import { Words } from "../components/Words";
import { common } from "../lib/i18n/messages";
import { Gate } from "./Gate";
import { Overlays } from "./Overlays";
import { RouteFocus } from "./RouteFocus";
import { SideNav } from "./SideNav";
import { TabBar } from "./TabBar";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <a href="#main" className="skip-link print:hidden">
        <Words en={common.en.skip} de={common.de.skip} />
      </a>
      <div className="flex min-h-dvh">
        <SideNav />
        <div className="flex min-w-0 flex-1 flex-col">
          {/* The clock and the battery of a phone stay readable above what scrolls. */}
          <div className="sticky top-0 z-10 h-[env(safe-area-inset-top)] flex-none bg-ground md:hidden print:hidden" />
          <OfflineLine />
          {/* Before the page: a long list would otherwise stand between it and "New expense". */}
          <TabBar />
          <main
            id="main"
            tabIndex={-1}
            className="flex-1 flex-col outline-none has-[>.task]:flex"
          >
            <Gate>{children}</Gate>
          </main>
        </div>
      </div>
      <RouteFocus />
      <Overlays />
    </>
  );
}
