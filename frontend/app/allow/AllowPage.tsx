"use client";

import { use, useEffect, useRef, useState } from "react";
import { browser } from "react-dom";

import { ErrorBlock } from "../components/ErrorBlock";
import { FormAlert } from "../components/FormAlert";
import { Slab } from "../components/Slab";
import { useTitle } from "../hooks/title";
import { useT } from "../hooks/translate";
import type { AccessRequest, ApiErrorCode } from "../lib/client";
import { loadPublicApi } from "../lib/data/publicApi";
import { ApiError } from "../lib/data/retry";
import { AllowSkeleton } from "./AllowSkeleton";
import { messages } from "./messages";

const codeOf = (reason: unknown): ApiErrorCode =>
  reason instanceof ApiError ? reason.code : "network";
const isGone = (code: ApiErrorCode | null) =>
  code === "invite_invalid" || code === "not_found";

/** A heading that says it all, and what that means. */
function Result({
  title,
  body,
  isAnswer = false,
}: {
  title: string;
  body: string;
  /** What was pressed is gone, so the heading takes the focus. */
  isAnswer?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (isAnswer) heading.current?.focus();
  }, [isAnswer]);
  return (
    <div className="wrap-anywhere">
      <h1 ref={heading} tabIndex={-1} className="mb-1.5 text-title">
        {title}
      </h1>
      <p className="text-muted">{body}</p>
    </div>
  );
}

function Request({ code }: { code: string }) {
  const t = useT(messages);
  const [request, setRequest] = useState<AccessRequest | null>(null);
  const [error, setError] = useState<ApiErrorCode | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [isBusy, setIsBusy] = useState(false);
  /** Whether a start password is on its way, once the answer is there. */
  const [wasSent, setWasSent] = useState<boolean | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    loadPublicApi()
      .then((api) => api.getAccessRequest(code, abort.signal))
      .then(setRequest, (reason) => {
        if (!abort.signal.aborted) setError(codeOf(reason));
      });
    return () => abort.abort();
  }, [code, attempt]);

  const allow = async () => {
    setIsBusy(true);
    setError(null);
    try {
      const api = await loadPublicApi();
      const { sent } = await api.allowAccess(code);
      setWasSent(sent);
      // It has done its work, so it need not stay in the history of this browser.
      history.replaceState(null, "", location.pathname);
    } catch (reason) {
      setError(codeOf(reason));
    }
    setIsBusy(false);
  };

  if (isGone(error)) {
    return (
      <Result
        title={t("gone")}
        body={t("goneBody")}
        isAnswer={request !== null}
      />
    );
  }
  if (!request) {
    return error ? (
      <ErrorBlock
        heading="h1"
        title={t("failed")}
        onRetry={() => {
          setError(null);
          setAttempt(attempt + 1);
        }}
      />
    ) : (
      <AllowSkeleton />
    );
  }
  const { name, email } = request;
  if (wasSent !== null) {
    return (
      <Result
        title={t(wasSent ? "done" : "hasAccount", { name })}
        body={t(wasSent ? "doneBody" : "hasAccountBody", { email })}
        isAnswer
      />
    );
  }
  if (error === "limit_reached") {
    return <Result title={t("full")} body={t("fullBody")} isAnswer />;
  }
  return (
    <>
      <h1 tabIndex={-1} className="mb-5 text-title">
        {t("title")}
      </h1>
      <div className="mb-5 bleed bg-wash px-(--m) py-3 wrap-anywhere">
        <p className="font-medium">{name}</p>
        <p>{email}</p>
        <p className="text-meta text-muted">{t("says")}</p>
      </div>
      <div className="stack-5">
        <p>{t("what")}</p>
        <FormAlert text={error && t(error === "busy" ? "busy" : "wrong")} />
        <Slab busy={isBusy} onClick={() => void allow()}>
          {t("allow")}
        </Slab>
      </div>
    </>
  );
}

/** The code is after the #, which no server ever sees. */
const read = () => location.hash.slice(1);

/** Where the email leads that asks the owner of this site for an account for somebody. Needs no sign-in. */
export function AllowPage() {
  use(browser());
  const t = useT(messages);
  useTitle(t("title"));
  // Not on every render, because the code goes away once it was used.
  const [code, setCode] = useState(read);
  useEffect(() => {
    const change = () => setCode(read());
    addEventListener("hashchange", change);
    return () => removeEventListener("hashchange", change);
  }, []);
  return code ? (
    <Request key={code} code={code} />
  ) : (
    <Result title={t("gone")} body={t("goneBody")} />
  );
}
