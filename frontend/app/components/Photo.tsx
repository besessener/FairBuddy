"use client";

import { useState } from "react";

import { useResource } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { common } from "../lib/i18n/messages";
import { Button } from "./Button";
import { messages } from "./photo/messages";

/** Asks for a signed address. It expires, so a picture that fails can be loaded again. */
export function Photo({
  groupId,
  imageId,
  alt,
  width,
  height,
}: {
  groupId: string;
  imageId: string;
  alt: string;
  width: number;
  height: number;
}) {
  const t = useT(messages);
  const c = useT(common);
  const [broken, setBroken] = useState<string | null>(null);
  const { status, data, reload } = useResource(
    `image:${imageId}`,
    (client, signal) => client.getImageUrl(groupId, imageId, signal),
  );
  const failed = status === "failed" || (data && data.url === broken);

  return (
    <span
      style={{ aspectRatio: `${width} / ${height}` }}
      className="relative block w-full overflow-hidden rounded bg-wash"
    >
      {failed ? (
        <span
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center text-meta"
        >
          {t("photoFailed")}
          <Button onClick={reload}>{c("retry")}</Button>
        </span>
      ) : (
        data && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={data.url}
            alt={alt}
            width={width}
            height={height}
            onError={() => setBroken(data.url)}
            className="size-full object-contain"
          />
        )
      )}
    </span>
  );
}
