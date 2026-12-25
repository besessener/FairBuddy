"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { messages } from "./messages";
import { Row, Section } from "./Section";

const ProfileDialog = dynamic(
  () => import("./ProfileDialog").then((module) => module.ProfileDialog),
  { ssr: false },
);

export function Profile() {
  const t = useT(messages);
  const profile = useAppState((state) => state.profile);
  const { guard, blocked } = useOnlineOnly();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Section id="profile">
      <Row
        mark={
          profile && (
            <Avatar
              name={profile.name}
              emoji={profile.emoji}
              color={profile.color}
              size={64}
            />
          )
        }
        title={
          profile ? (
            <span className="text-title">{profile.name}</span>
          ) : (
            t("nameless")
          )
        }
        hint={profile ? undefined : t("namelessHint")}
      >
        <Button
          aria-disabled={blocked}
          aria-label={t(profile ? "changeOf" : "addOf", { what: t("profile") })}
          onClick={() => guard(() => setIsOpen(true))}
        >
          {t(profile ? "change" : "add")}
        </Button>
      </Row>
      {isOpen && <ProfileDialog onClose={() => setIsOpen(false)} />}
    </Section>
  );
}
