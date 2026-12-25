"use client";

import { useState } from "react";

import type { Group } from "../lib/client";
import { TILES } from "./tiles";

const SIZES = {
  36: "size-9 rounded-control text-[1.25rem]",
  44: "size-11 rounded-control text-[1.5rem]",
  64: "size-16 rounded-card text-[2.25rem]",
};

export function GroupMark({
  group,
  size = 44,
}: {
  group: Pick<Group, "emoji" | "color" | "imageUrl">;
  size?: keyof typeof SIZES;
}) {
  // Signed addresses expire; then the emoji is there.
  const [broken, setBroken] = useState<string | null>(null);
  const image = group.imageUrl !== broken ? group.imageUrl : null;
  return (
    <span
      aria-hidden="true"
      className={`grid flex-none place-items-center overflow-hidden leading-none ${TILES[group.color]} ${SIZES[size]}`}
    >
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          onError={() => setBroken(image)}
          className="size-full object-cover"
        />
      ) : (
        group.emoji
      )}
    </span>
  );
}
