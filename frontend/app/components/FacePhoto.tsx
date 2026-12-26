"use client";

import { useEffect, useSyncExternalStore } from "react";

import type { ImageId } from "../lib/client";
import { faceUrl, subscribeFaces, wantFace } from "../lib/faces";

/**
 * Lies on the emoji, which is there until the photo has loaded, and stays when that fails. The line around it keeps a
 * white photo a square on a white page. When the photo changes the old one stays until the new one can be drawn.
 */
export function FacePhoto({ id }: { id: ImageId }) {
  const url = useSyncExternalStore(
    subscribeFaces,
    () => faceUrl(id),
    () => null,
  );
  useEffect(() => wantFace(id), [id]);
  return (
    url && (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={url}
        alt=""
        decoding="sync"
        onLoad={({ currentTarget }) => (currentTarget.hidden = false)}
        onError={({ currentTarget }) => (currentTarget.hidden = true)}
        className="absolute inset-0 size-full rounded-[inherit] border object-cover"
      />
    )
  );
}
