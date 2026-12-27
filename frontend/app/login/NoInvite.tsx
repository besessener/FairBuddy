"use client";

import { useState } from "react";

import { useT } from "../hooks/translate";
import { AskForm } from "./AskForm";
import { messages } from "./messages";
import { TrialLink } from "./TrialLink";

/** Where the number of accounts is limited: somebody asks, has asked, or there is no room. */
export function NoInvite({
  step,
  ...form
}: { step: "ask" | "asked" | "full" } & Omit<
  Parameters<typeof AskForm>[0],
  "name" | "onName"
>) {
  const t = useT(messages);
  // Here, because the form goes away once it was sent, and "Wrong address?" brings it back.
  const [name, setName] = useState("");
  if (step === "ask") {
    return <AskForm {...form} name={name} onName={setName} />;
  }
  if (step === "asked") {
    return (
      <p className="wrap-anywhere">{t("askedBody", { email: form.email })}</p>
    );
  }
  return (
    <>
      <p className="mb-5">{t("fullBody")}</p>
      <TrialLink isPrimary />
    </>
  );
}
