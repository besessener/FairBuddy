"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { ActionRow } from "../../components/ActionRow";
import { Avatar } from "../../components/Avatar";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { messages } from "./messages";
import { Section } from "./Section";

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
    <Section id="profile" hideTitle>
      <ActionRow
        mark={
          profile && (
            <Avatar
              name={profile.name}
              emoji={profile.emoji}
              color={profile.color}
              imageId={profile.imageId}
              size={52}
            />
          )
        }
        title={
          profile ? (
            <span className="text-head">{profile.name}</span>
          ) : (
            t("nameless")
          )
        }
        hint={profile ? undefined : t("namelessHint")}
        aria-haspopup="dialog"
        aria-disabled={blocked}
        aria-label={
          profile
            ? `${t("changeOf", { what: t("profile") })}, ${profile.name}`
            : undefined
        }
        onClick={() => guard(() => setIsOpen(true))}
      />
      {isOpen && <ProfileDialog onClose={() => setIsOpen(false)} />}
    </Section>
  );
}
