"use client";

import { useEffect, useState } from "react";

import { AppLink } from "../components/AppLink";
import { ErrorBlock } from "../components/ErrorBlock";
import { useT } from "../hooks/translate";
import { withBasePath } from "../lib/basePath";
import type { ApiErrorCode, InvitePreview } from "../lib/client";
import { ApiError } from "../lib/data/retry";
import { loginUrl } from "../lib/urls";
import { keepInvite } from "./invite";
import { messages } from "./messages";
import { InvalidInvite, InviteHead, JoinSkeleton } from "./Pieces";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

/** The only request without an account. */
async function load(code: string, signal: AbortSignal): Promise<InvitePreview> {
  const { createHttpApi } = await import("../lib/data/http");
  const client = createHttpApi({
    baseUrl: API_URL,
    getToken: () => Promise.reject(new ApiError(401, "unauthorized")),
    onReach: () => undefined,
    now: () => Date.now(),
  });
  return client.previewInvite(code, signal);
}

/** Who invites to what. Joining needs an account; the invite waits until there is one. */
export function Preview({ code }: { code: string }) {
  const t = useT(messages);
  const [invite, setInvite] = useState<InvitePreview | null>(null);
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    load(code, abort.signal).then(setInvite, (reason) => {
      if (abort.signal.aborted) return;
      setError(reason instanceof ApiError ? reason.code : "internal");
    });
    return () => abort.abort();
  }, [code, attempt]);

  if (error === "invite_invalid" || error === "not_found") {
    return <InvalidInvite isSignedIn={false} />;
  }
  if (error) {
    return (
      <>
        <h1 className="sr-only">{t("title")}</h1>
        <ErrorBlock
          title={t("failed")}
          onRetry={() => {
            setError(null);
            setAttempt(attempt + 1);
          }}
        />
      </>
    );
  }
  if (!invite) return <JoinSkeleton />;
  const next = withBasePath("/join/");
  return (
    <>
      <InviteHead invite={invite} />
      <p className="my-6 text-center text-body text-balance">{t("what")}</p>
      <div className="space-y-3">
        <AppLink
          href={loginUrl("signup", next)}
          onClick={keepInvite}
          className="button button-primary w-full"
        >
          {t("withEmail")}
        </AppLink>
        <AppLink
          href={loginUrl("signin", next)}
          onClick={keepInvite}
          className="button w-full"
        >
          {t("signIn")}
        </AppLink>
      </div>
    </>
  );
}
