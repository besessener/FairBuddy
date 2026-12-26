"use client";

import { useState } from "react";

import type { Group } from "../lib/client";
import { FACES } from "./tiles";

const SIZES = {
  28: "size-7 text-[1rem]",
  36: "size-9 text-[1.25rem]",
  48: "size-12 text-[1.625rem]",
  64: "size-16 text-[2.25rem]",
};

export function GroupMark({
  group,
  size = 48,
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
      className={`keep-colors grid flex-none place-items-center overflow-hidden rounded bg-face leading-none ${FACES[group.color]} ${SIZES[size]}`}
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
