"use client";

import { FormAlert } from "../components/FormAlert";
import { useT } from "../hooks/translate";
import { messages } from "./messages";

/**
 * Why nobody is signed in. A browser says "cancelled" also when it has no fitting passkey, so there is a quiet word
 * in both cases.
 */
export function Outcome({
  error,
  wasCancelled,
}: {
  error: string | null;
  wasCancelled: boolean;
}) {
  const t = useT(messages);
  return (
    <div>
      <FormAlert text={error} />
      <p role="status" className="text-muted">
        {wasCancelled && t("notDone")}
      </p>
    </div>
  );
}
