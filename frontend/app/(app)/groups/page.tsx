import { Suspense } from "react";

import { GroupsPage } from "./GroupsPage";
import { GroupsSkeleton } from "./GroupsSkeleton";

export const metadata = { title: "Groups" };

export default function Page() {
  return (
    <Suspense fallback={<GroupsSkeleton />}>
      <GroupsPage />
    </Suspense>
  );
}
