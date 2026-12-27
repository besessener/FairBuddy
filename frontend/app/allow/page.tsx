import type { Metadata } from "next";
import { Suspense } from "react";

import { PageFooter } from "../components/PageFooter";
import { PlainPage } from "../components/PlainPage";
import { AllowPage } from "./AllowPage";
import { AllowSkeleton } from "./AllowSkeleton";

export const metadata: Metadata = {
  title: "Allow access",
  description: "The owner of this FairBuddy lets somebody in.",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <PlainPage narrow>
      {/* The least that comes, or the footer would jump up. */}
      <div className="min-h-84">
        <Suspense fallback={<AllowSkeleton />}>
          <AllowPage />
        </Suspense>
      </div>
      <PageFooter />
    </PlainPage>
  );
}
