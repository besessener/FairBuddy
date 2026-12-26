import { Suspense } from "react";

import { SettingsPage } from "./SettingsPage";
import { SettingsSkeleton } from "./SettingsSkeleton";

export const metadata = { title: "Settings" };

export default function Page() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsPage />
    </Suspense>
  );
}
