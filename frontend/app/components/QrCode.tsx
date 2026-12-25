"use client";

import { type CSSProperties, type ReactNode, useEffect, useState } from "react";

import { useT } from "../hooks/i18n";
import { encodeQr } from "../lib/qr";
import { Button } from "./Button";
import { Dialog } from "./Dialog";
import { messages } from "./copy/messages";

type Encoded = { size: number; path: string };
type Data = string | Uint8Array<ArrayBuffer>;

/** Modules on each side, which scanners need. */
const QUIET = 4;

/** Pure black on white in both themes, with its quiet zone. */
function Code({
  code,
  label,
  width,
}: {
  code: Encoded | null;
  label: string;
  /** In rem. On a white page the quiet zone then reaches into the margin on the left, so that the code is in line with the text. */
  width?: number;
}) {
  const all = (code?.size ?? 37) + QUIET * 2;
  return (
    <svg
      data-testid="qr-svg"
      role="img"
      aria-label={label}
      viewBox={`-${QUIET} -${QUIET} ${all} ${all}`}
      shapeRendering="crispEdges"
      style={
        width
          ? ({
              width: `${width}rem`,
              // Never out of the page.
              "--quiet": `max(1px - var(--m), ${(-width * QUIET) / all}rem)`,
            } as CSSProperties)
          : undefined
      }
      className={`keep-colors aspect-square max-w-full ${width ? "pointer-events-none ml-(--quiet) flex-none dark:ml-0 dark:bg-white" : "w-full bg-white"}`}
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
  width = 12,
}: {
  data: Data;
  label: string;
  caption?: ReactNode;
  /** In rem. */
  width?: number;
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
      <p role="alert" className="text-error">
        {t("qrFailed")}
      </p>
    );
  }
  const code = ready?.code ?? null;

  return (
    <figure className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <Code code={code} label={label} width={width} />
      <figcaption className="flex-[1_1_6.5rem] text-meta text-muted">
        {caption}
        <Button
          onClick={() => setLarge(true)}
          className="flex text-body text-ink"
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
            <p className="mt-3 text-center text-muted">{t("scanHint")}</p>
          </div>
        </Dialog>
      )}
    </figure>
  );
}
