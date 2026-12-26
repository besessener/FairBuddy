"use client";

import { useState } from "react";

import { endOffer, offeredStrip } from "./offer";

/** Decided when the activity is drawn first. `isWanted`: there is something that others have done. */
export function PushOffer({ isWanted }: { isWanted: boolean }) {
  const [Strip, setStrip] = useState(() => (isWanted ? offeredStrip() : null));
  if (!Strip) return null;
  return (
    <Strip
      onDone={() => {
        endOffer();
        setStrip(null);
      }}
    />
  );
}
