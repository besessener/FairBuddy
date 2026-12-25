"use client";

import { Crash } from "./components/Crash";

export default function ErrorPage({ error }: { error: unknown }) {
  return (
    <main className="grid min-h-dvh place-items-center">
      <Crash error={error} />
    </main>
  );
}
