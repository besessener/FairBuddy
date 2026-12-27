"use client";

import { useEffect, useState } from "react";

import { AppLink } from "../components/AppLink";
import { ErrorBlock } from "../components/ErrorBlock";
import { SlabLink } from "../components/SlabLink";
import { useT } from "../hooks/translate";
import type { ApiErrorCode, InvitePreview } from "../lib/client";
import { loadPublicApi } from "../lib/data/publicApi";
import { ApiError } from "../lib/data/retry";
import { joinUrl, loginUrl } from "../lib/urls";
import { keepInvite } from "./invite";
import { messages } from "./messages";
import { InvalidInvite, InviteHead, JoinSkeleton } from "./Pieces";

async function load(code: string, signal: AbortSignal): Promise<InvitePreview> {
  const api = await loadPublicApi();
  return api.previewInvite(code, signal);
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
  const keep = () => keepInvite(invite.name);
  return (
    <>
      <InviteHead invite={invite} />
      <p className="my-6">{t("what")}</p>
      <div>
        <SlabLink href={loginUrl("signup", joinUrl())} onClick={keep}>
          {t("withEmail")}
        </SlabLink>
        <AppLink
          href={loginUrl("signin", joinUrl())}
          onClick={keep}
          className="word mt-2"
        >
          {t("signIn")}
        </AppLink>
      </div>
    </>
  );
}
