"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";

import { ActionRow } from "../../components/ActionRow";
import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { FieldError } from "../../components/FieldFrame";
import { GroupMark } from "../../components/GroupMark";
import { useActions, useAppState, useTrialGroups } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useSend } from "../../hooks/send";
import type { Backup } from "../../lib/export/backup";
import { people } from "../../lib/people";
import { showToast } from "../../lib/toast";
import { messages } from "./messages";
import { focusHeading, Row, Section } from "./Section";
import { useBackup } from "./useBackup";

const MoveTrial = dynamic(
  () => import("./MoveTrial").then((module) => module.MoveTrial),
  { ssr: false },
);
const RestoreDialog = dynamic(
  () => import("./RestoreDialog").then((module) => module.RestoreDialog),
  { ssr: false },
);

function TrialGroups() {
  const t = useT(messages);
  const count = useTrialGroups().length;
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  return (
    <>
      {count > 0 && (
        <Row title={t("moveTrial", { count })}>
          <Button variant="main" onClick={() => setIsOpen(true)}>
            {t("move")}
          </Button>
        </Row>
      )}
      {isOpen && <MoveTrial onLater={close} onClose={close} />}
    </>
  );
}

function RestoreRow() {
  const t = useT(messages);
  const { guard, blocked } = useOnlineOnly();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);
  const [backup, setBackup] = useState<Backup | null>(null);

  const read = async (file: File) => {
    const { parseBackup } = await import("../../lib/export/backup");
    const found = parseBackup(await file.text().catch(() => ""));
    setBackup(found);
    setError(!found);
  };
  return (
    <>
      <div>
        <ActionRow
          title={t("restore")}
          hint={t("restoreHint")}
          icon="upload"
          aria-disabled={blocked}
          onClick={() => guard(() => input.current?.click())}
        />
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            if (file) void read(file);
            // The same file can be chosen again.
            event.target.value = "";
          }}
        />
        {error && (
          <div className="pb-3">
            <FieldError text={t("notBackup")} isAlert />
          </div>
        )}
      </div>
      {backup && (
        <RestoreDialog backup={backup} onClose={() => setBackup(null)} />
      )}
    </>
  );
}

function DeletedGroups() {
  const t = useT(messages);
  const format = useFormat();
  const deleted = useAppState((state) => state.deletedGroups);
  const { send, isBusy } = useSend();
  if (deleted.length === 0) return null;
  return (
    <div className="pt-5">
      <h3 className="font-medium">{t("deleted")}</h3>
      <ul className="divide-y">
        {deleted.map((group) => (
          <li key={group.id}>
            <Row
              mark={<GroupMark group={{ ...group, imageUrl: null }} />}
              title={group.name}
              hint={t("deletedUntil", {
                date: format.date(group.purgeAt, "long"),
              })}
            >
              <Button
                icon="undo"
                busy={isBusy}
                aria-label={`${t("bringBack")}: ${group.name}`}
                onClick={async () => {
                  const isBack = await send((client) =>
                    client.restoreGroup(group.id),
                  );
                  if (isBack) {
                    focusHeading("data");
                    showToast({ text: t("broughtBack", { name: group.name }) });
                  }
                }}
              >
                {t("bringBack")}
              </Button>
            </Row>
          </li>
        ))}
      </ul>
    </div>
  );
}

function HiddenPeople() {
  const t = useT(messages);
  const groups = useAppState((state) => state.groups);
  const profile = useAppState((state) => state.profile);
  const { putProfile } = useActions();
  const { guard, blocked } = useOnlineOnly();
  if (!profile) return null;
  // Somebody without a shared group has no name here any more.
  const hidden = people(Object.values(groups), []).filter(({ key }) =>
    profile.hidden.includes(key),
  );
  if (hidden.length === 0) return null;
  return (
    <div className="pt-5">
      <h3 className="font-medium">{t("hidden")}</h3>
      <p className="text-meta text-muted">{t("hiddenHint")}</p>
      <ul className="divide-y">
        {hidden.map(({ key, name, ...look }) => (
          <li key={key}>
            <Row
              mark={
                <Avatar
                  name={name}
                  emoji={look.emoji}
                  color={look.color}
                  imageId={look.imageId}
                />
              }
              title={name}
            >
              <Button
                icon="eye"
                aria-disabled={blocked}
                aria-label={`${t("show")}: ${name}`}
                onClick={() =>
                  guard(() => {
                    focusHeading("data");
                    putProfile({
                      ...profile,
                      hidden: profile.hidden.filter((other) => other !== key),
                    });
                  })
                }
              >
                {t("show")}
              </Button>
            </Row>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Data() {
  const t = useT(messages);
  const { save, isBusy, blocked } = useBackup();
  return (
    <Section id="data">
      <TrialGroups />
      <ActionRow
        title={t("backup")}
        hint={t("backupHint")}
        icon="download"
        busy={isBusy}
        aria-disabled={blocked}
        aria-label={`${t("download")}: ${t("backup")}`}
        onClick={() => !isBusy && save()}
      />
      <RestoreRow />
      <DeletedGroups />
      <HiddenPeople />
    </Section>
  );
}
