import type { Metadata } from "next";
import { Suspense } from "react";

import { PageFooter } from "../components/PageFooter";
import { PlainPage } from "../components/PlainPage";
import { ToastHost } from "../components/ToastHost";
import { LoginPage } from "./LoginPage";
import { LoginSkeleton } from "./LoginSkeleton";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to FairBuddy or create an account with your email.",
};

export default function Page() {
  return (
    <PlainPage narrow>
      {/* As high as the longest form, so that the footer does not jump. */}
      <div className="min-h-[38rem]">
        <Suspense fallback={<LoginSkeleton />}>
          <LoginPage />
        </Suspense>
      </div>
      <PageFooter />
      <ToastHost />
    </PlainPage>
  );
}
