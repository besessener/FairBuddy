import { Suspense } from "react";

import { GroupPage } from "./GroupPage";
import { GroupSkeleton } from "./GroupSkeleton";

export const metadata = { title: "Group" };

export default function Page() {
  return (
    <Suspense fallback={<GroupSkeleton />}>
      <GroupPage />
    </Suspense>
  );
}
