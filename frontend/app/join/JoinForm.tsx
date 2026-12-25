"use client";

import {
  type FormEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";

import { Button } from "../components/Button";
import { ErrorBlock } from "../components/ErrorBlock";
import { FormAlert } from "../components/FormAlert";
import { TextField } from "../components/TextField";
import { textError } from "../features/member/people";
import { useActions, useAppState, useHome, useResource } from "../hooks/data";
import { useT } from "../hooks/i18n";
import { focusInvalid } from "../hooks/invalid";
import { useGo } from "../hooks/screen";
import type { GroupId, InviteDetails, MemberId } from "../lib/client";
import { ApiError } from "../lib/data/retry";
import { errorKey, errors } from "../lib/i18n/errors";
import { newProfile } from "../lib/people";
import { showToast } from "../lib/toast";
import { ulid } from "../lib/ulid";
import { groupUrl } from "../lib/urls";
import { type Choice, likelyChoice, NEW } from "./choice";
import { forgetInvite } from "./invite";
import { messages } from "./messages";
import { InvalidInvite, InviteHead, JoinSkeleton } from "./Pieces";

function Form({
  code,
  spot,
  invite,
  onChanged,
}: {
  code: string;
  spot: MemberId | null;
  invite: InviteDetails;
  /** Somebody else was faster: the open spots have to be read again. */
  onChanged: () => void;
}) {
  const t = useT(messages);
  const e = useT(errors);
  const go = useGo();
  const { run } = useActions();
  const profile = useAppState((state) => state.profile);
  const { spots } = invite;
  const [picked, setPicked] = useState<Choice | null>(() =>
    likelyChoice(spots, spot, profile?.name),
  );
  const isThere = picked === NEW || spots.some(({ id }) => id === picked);
  const choice = isThere ? picked : likelyChoice(spots, null, undefined);
  const [name, setName] = useState(profile?.name ?? "");
  const [nameError, setNameError] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isJoining = useRef(false);

  const join = async () => {
    const mine = spots.find(({ id }) => id === choice);
    const called = mine?.name ?? name.trim();
    isJoining.current = true;
    setIsBusy(true);
    setError(null);
    const input = mine
      ? { claim: mine.id }
      : { new: { id: ulid(), name: called } };
    try {
      const { groupId } = await run(async (client) => {
        if (!profile) {
          await client.putProfile(newProfile(called, navigator.languages));
        }
        return client.joinInvite(code, input);
      });
      forgetInvite();
      showToast({ text: t("joined", { group: invite.name }) });
      await go(groupUrl({ g: groupId }), { replace: true });
    } catch (reason) {
      const known = reason instanceof ApiError ? reason : null;
      const wasFaster =
        known?.code === "spot_taken" || known?.code === "not_found";
      setError(
        wasFaster
          ? t("taken")
          : e(errorKey(known?.code ?? "internal", known?.fields)),
      );
      if (wasFaster || known?.code === "invite_invalid") onChanged();
      isJoining.current = false;
      setIsBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isJoining.current) return;
    if (!choice) return setError(t("choose"));
    const wrong = choice === NEW ? textError("name", name) : null;
    if (wrong) {
      setNameError(t(wrong));
      return focusInvalid(event.currentTarget);
    }
    void join();
  };

  const options = [...spots, { id: NEW, name: t("new") }];
  // Who overlooks their name would get a second spot, and what the first one owes stays open.
  const same =
    choice === NEW &&
    spots.find(({ id }) => id === likelyChoice(spots, null, name));
  return (
    <form noValidate onSubmit={submit} className="mt-8 space-y-5">
      {spots.length > 0 && (
        <fieldset className="min-w-0">
          <legend className="text-title">{t("who")}</legend>
          <p className="mt-0.5 mb-3 text-small text-muted-foreground">
            {t("whoHint")}
          </p>
          <div className="divide-y overflow-hidden rounded-card bg-card card-lift">
            {options.map((option) => (
              <label
                key={option.id}
                className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2 text-body hover:bg-muted has-checked:bg-accent-soft has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-foreground"
              >
                <input
                  type="radio"
                  name="who"
                  value={option.id}
                  checked={option.id === choice}
                  onChange={() => {
                    setPicked(option.id);
                    setError(null);
                  }}
                  className="size-5 flex-none accent-foreground"
                />
                <span className="min-w-0 wrap-anywhere">{option.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {choice === NEW && (
        <div>
          <TextField
            label={t("name")}
            name="name"
            value={name}
            autoComplete="given-name"
            maxLength={40}
            error={nameError}
            onChange={(value) => {
              setName(value);
              setNameError(undefined);
            }}
          />
          <div role="status">
            {same && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <p className="min-w-0 flex-[1_1_9rem] text-body wrap-anywhere">
                  {t("same", { name: same.name })}
                </p>
                <Button
                  className="min-h-11 px-4"
                  onClick={(event) => {
                    setPicked(same.id);
                    // The button goes away.
                    event.currentTarget.form
                      ?.querySelector<HTMLElement>(`[value="${same.id}"]`)
                      ?.focus();
                  }}
                >
                  {t("isMe")}
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
      <FormAlert text={error} />
      <Button type="submit" variant="primary" full busy={isBusy}>
        {t("join")}
      </Button>
    </form>
  );
}

/** For somebody who is signed in. Whoever is in the group already goes straight there. */
export function JoinForm({
  code,
  spot,
}: {
  code: string;
  spot: MemberId | null;
}) {
  const t = useT(messages);
  const go = useGo();
  const home = useHome();
  const { status, data, error, reload } = useResource(
    `invite:${code}`,
    (client, signal) => client.openInvite(code, signal),
  );
  const [wasOutside, setWasOutside] = useState(false);
  if (data && !data.joinedGroupId && !wasOutside) setWasOutside(true);

  // After joining the form itself leads on.
  const joined = wasOutside ? null : (data?.joinedGroupId ?? null);
  const enter = useEffectEvent((id: GroupId) => {
    forgetInvite();
    void go(groupUrl({ g: id }), { replace: true });
  });
  useEffect(() => {
    if (joined) enter(joined);
  }, [joined]);

  if (status === "failed" && error?.code === "invite_invalid") {
    return <InvalidInvite isSignedIn />;
  }
  if (home.status === "failed" || (status === "failed" && !data)) {
    return (
      <>
        <h1 className="sr-only">{t("title")}</h1>
        <ErrorBlock
          title={t("failed")}
          onRetry={() => {
            home.retry();
            reload();
          }}
        />
      </>
    );
  }
  if (!data || joined || home.status === "loading") return <JoinSkeleton />;
  return (
    <>
      <InviteHead invite={data} people={data.memberCount} />
      <Form code={code} spot={spot} invite={data} onChanged={reload} />
    </>
  );
}
