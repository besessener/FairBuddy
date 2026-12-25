import { Suspense } from "react";

import { FriendsPage } from "./FriendsPage";
import { FriendsSkeleton } from "./FriendsSkeleton";

export const metadata = { title: "Friends" };

export default function Page() {
  return (
    <Suspense fallback={<FriendsSkeleton />}>
      <FriendsPage />
    </Suspense>
  );
}
