"use client";

import { Crash } from "../components/RootEffects";

/** Inside the frame: the navigation stays, so that there is a way out. */
export default function AppError({ error }: { error: unknown }) {
  return <Crash page error={error} />;
}
