"use client";

import { type FormEvent, useState } from "react";

import { FormAlert } from "../components/FormAlert";
import { Slab } from "../components/Slab";
import { TextField } from "../components/TextField";
import { focusInvalid } from "../hooks/invalid";
import { useT } from "../hooks/translate";
import { isEmail } from "../lib/auth/check";
import { authErrors } from "../lib/auth/messages";
import { loadPublicApi } from "../lib/data/publicApi";
import { ApiError } from "../lib/data/retry";
import { LIMITS } from "../lib/domain/limits";
import { checkText } from "../lib/domain/text";
import { EmailField } from "./EmailField";
import { messages } from "./messages";

/** For everybody without an invite. The owner of the site decides. */
export function AskForm({
  limit,
  email,
  name,
  onEmail,
  onName,
  onAsked,
  onChanged,
}: {
  limit: number;
  email: string;
  name: string;
  onEmail: (email: string) => void;
  onName: (name: string) => void;
  onAsked: () => void;
  /** The last place is gone, or nobody has to ask any more. */
  onChanged: () => void;
}) {
  const t = useT(messages);
  const e = useT(authErrors);
  const [wasSent, setWasSent] = useState(false);
  /** The server looks closer than we do. */
  const [refused, setRefused] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const checked = checkText("name", name);
  const isGood = isEmail(email) && email !== refused;

  const ask = async (form: HTMLFormElement, called: string) => {
    setIsBusy(true);
    setError(null);
    try {
      const api = await loadPublicApi();
      await api.askForAccess({ email: email.trim(), name: called });
      return onAsked();
    } catch (reason) {
      const { code, fields } =
        reason instanceof ApiError ? reason : new ApiError(0, "network");
      if (code === "limit_reached" || code === "not_found") return onChanged();
      if (fields.some(({ path }) => path === "email")) {
        setRefused(email);
        focusInvalid(form);
      } else if (code === "too_many") setError(t("tooManyToday"));
      else if (code === "busy") setError(t("busy"));
      else setError(e(code === "network" ? "offline" : "unknown"));
    }
    setIsBusy(false);
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWasSent(true);
    if (!isGood || "error" in checked) return focusInvalid(event.currentTarget);
    void ask(event.currentTarget, checked.value);
  };

  return (
    <form noValidate onSubmit={submit} className="stack-5">
      <p>{t("hobby", { limit: String(limit) })}</p>
      <EmailField
        value={email}
        isBad={wasSent && !isGood}
        onChange={(value) => {
          onEmail(value);
          setError(null);
        }}
      />
      <TextField
        label={t("name")}
        name="name"
        autoComplete="name"
        maxLength={LIMITS.name}
        value={name}
        error={
          wasSent && "error" in checked
            ? t(checked.error === "characters" ? "nameBad" : "nameMissing")
            : undefined
        }
        onChange={(value) => {
          onName(value);
          setError(null);
        }}
      />
      <FormAlert text={error} />
      <Slab type="submit" busy={isBusy}>
        {t("ask")}
      </Slab>
    </form>
  );
}
