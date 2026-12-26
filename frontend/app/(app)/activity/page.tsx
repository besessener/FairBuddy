import { Suspense } from "react";

import { ActivityPage } from "./ActivityPage";
import { ActivitySkeleton } from "./ActivitySkeleton";

export const metadata = { title: "Activity" };

export default function Page() {
  return (
    <Suspense fallback={<ActivitySkeleton />}>
      <ActivityPage />
    </Suspense>
  );
}
