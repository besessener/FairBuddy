"use client";

import { type ReactNode, useEffect, useState } from "react";

import { useT } from "../hooks/i18n";
import { encodeQr } from "../lib/qr";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { messages } from "./copy/messages";

type Encoded = { size: number; path: string };
type Data = string | Uint8Array<ArrayBuffer>;

/** Pure black on white in both themes, with the quiet zone that scanners need. */
function Code({ code, label }: { code: Encoded | null; label: string }) {
  return (
    <svg
      data-testid="qr-svg"
      role="img"
      aria-label={label}
      viewBox={code ? `-4 -4 ${code.size + 8} ${code.size + 8}` : "0 0 1 1"}
      shapeRendering="crispEdges"
      className="keep-colors aspect-square w-full bg-white"
    >
      {code && <path d={code.path} fill="#000" />}
    </svg>
  );
}

function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !("wakeLock" in navigator)) return;
    const lock = navigator.wakeLock.request("screen").catch(() => null);
    return () => void lock.then((held) => held?.release());
  }, [active]);
}

export function QrCode({
  data,
  label,
  caption,
}: {
  data: Data;
  label: string;
  caption?: ReactNode;
}) {
  const t = useT(messages);
  const [result, setResult] = useState<{
    data: Data;
    code: Encoded | null;
  } | null>(null);
  const [large, setLarge] = useState(false);
  useWakeLock(large);

  useEffect(() => {
    let current = true;
    const done = (code: Encoded | null) => {
      if (current) setResult({ data, code });
    };
    encodeQr(data).then(done, () => done(null));
    return () => {
      current = false;
    };
  }, [data]);

  const ready = result?.data === data ? result : null;
  if (ready && !ready.code) {
    return (
      <p role="alert" className="text-body text-destructive">
        {t("qrFailed")}
      </p>
    );
  }
  const code = ready?.code ?? null;

  return (
    <figure className="mx-auto w-full max-w-80 lg:max-w-70">
      <div className="overflow-hidden rounded-card border">
        <Code code={code} label={label} />
      </div>
      <figcaption className="mt-2 text-center text-small text-muted-foreground">
        {caption}
        <Button
          variant="quiet"
          onClick={() => setLarge(true)}
          className="mx-auto flex text-foreground"
        >
          {t("larger")}
        </Button>
      </figcaption>
      {large && (
        <Dialog
          title={label}
          size="full"
          theme="light"
          onClose={() => setLarge(false)}
        >
          <div className="mx-auto flex min-h-full w-full max-w-[min(40rem,calc(100dvh-9rem))] flex-col justify-center">
            <Code code={code} label={label} />
            <p className="mt-3 text-center text-small text-muted-foreground">
              {t("scanHint")}
            </p>
          </div>
        </Dialog>
      )}
    </figure>
  );
}
