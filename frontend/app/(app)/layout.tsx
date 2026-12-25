import type { ReactNode } from "react";

import { OfflineLine } from "../components/OfflineLine";
import { Words } from "../components/Words";
import { common } from "../lib/i18n/messages";
import { Gate } from "./Gate";
import { Overlays } from "./Overlays";
import { PhoneHeader } from "./PhoneHeader";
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
          <PhoneHeader />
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
