"use client";

import { useEffect, useState } from "react";

import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { messages } from "./messages";

/** Makes a small square of the chosen file, and says why when that is not possible. */
export function usePicture(onReady: (jpeg: Blob) => void): {
  pick: (file: File) => Promise<void>;
  busy: boolean;
  error: string | undefined;
} {
  const t = useT(messages);
  const { keepPhoto } = useActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  return {
    busy,
    error,
    async pick(file) {
      setBusy(true);
      setError(undefined);
      try {
        const { prepareImage } = await import("../../lib/image");
        const jpeg = await prepareImage(file, "group");
        await keepPhoto(jpeg); // so that saving does not have to wait for it
        onReady(jpeg);
      } catch (reason) {
        const isLarge = (reason as Error).message === "size";
        setError(t(isLarge ? "photoSize" : "photoType"));
      }
      setBusy(false);
    },
  };
}

/** A picture that is not saved yet, with an address to show it. */
export function useLocalPhoto() {
  const [photo, setPhoto] = useState<{ jpeg: Blob; url: string } | null>(null);
  const url = photo?.url;
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);
  return [
    photo,
    (jpeg: Blob | null) =>
      setPhoto(jpeg && { jpeg, url: URL.createObjectURL(jpeg) }),
  ] as const;
}
