"use client";

import { useState, useSyncExternalStore } from "react";

import { CheckRow } from "../../components/CheckRow";
import { useMode } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { type Session, session } from "../../lib/auth/session";
import { disablePush, enablePush } from "../../lib/push";
import { answerPush, pushState, subscribePush } from "../../lib/pushMemory";
import { showToast } from "../../lib/toast";
import { messages } from "../notifications/messages";
import { focusHeading, Row, Section } from "./Section";

function Device({ session }: { session: Session }) {
  const t = useT(messages);
  const { guard } = useOnlineOnly();
  const state = useSyncExternalStore(subscribePush, pushState);
  const [isBusy, setIsBusy] = useState(false);

  const turn = async (on: boolean) => {
    if (isBusy) return;
    setIsBusy(true);
    answerPush();
    try {
      if (!on) await disablePush();
      // The switch goes away.
      else if ((await enablePush(session)) === "denied") {
        focusHeading("notifications");
      }
    } catch {
      showToast({ text: t("failed"), tone: "error" });
    }
    setIsBusy(false);
  };

  if (state === "none") return null;
  return (
    <Section id="notifications">
      {state === "on" || state === "off" ? (
        <CheckRow
          kind="switch"
          label={t("here")}
          hint={t("hint")}
          checked={state === "on"}
          // Turning off works everywhere: only the browser has to know.
          onChange={(on) => (on ? guard(() => void turn(on)) : void turn(on))}
        />
      ) : (
        // A switch that cannot do anything would only raise questions.
        <Row title={t(state)} hint={t(`${state}Hint`)} />
      )}
    </Section>
  );
}

/** Without an account there is nobody else who could change something. */
export function Notifications() {
  return useMode() === "cloud" && session ? <Device session={session} /> : null;
}
