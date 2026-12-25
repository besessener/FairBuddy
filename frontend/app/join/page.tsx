import type { Metadata } from "next";
import { Suspense } from "react";

import { PageFooter } from "../components/PageFooter";
import { PlainPage } from "../components/PlainPage";
import { ToastHost } from "../components/ToastHost";
import { JoinPage } from "./JoinPage";
import { JoinSkeleton } from "./Pieces";

export const metadata: Metadata = {
  title: "Join a group",
  description: "Join a group on FairBuddy and split expenses with friends.",
};

export default function Page() {
  return (
    <PlainPage narrow>
      <Suspense fallback={<JoinSkeleton />}>
        <JoinPage />
      </Suspense>
      <PageFooter />
      <ToastHost />
    </PlainPage>
  );
}
