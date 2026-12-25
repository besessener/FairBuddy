"use client";

import { useState } from "react";

import type { Group } from "../../lib/client";
import { endOffer, isBusy, offerFor } from "./offer";

/** Decided when the page is drawn first, so that nothing moves later. */
export function PasskeyOffer({ groups }: { groups: Group[] }) {
  const [Strip, setStrip] = useState(() => offerFor(groups));
  if (!Strip || isBusy(groups)) return null;
  return (
    <Strip
      onDone={(declined) => {
        endOffer(declined);
        setStrip(null);
      }}
    />
  );
}
