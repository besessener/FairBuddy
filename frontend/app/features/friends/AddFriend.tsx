"use client";

import dynamic from "next/dynamic";
import { type ComponentProps, useState } from "react";

import { Button } from "../../components/Button";
import { useT } from "../../hooks/i18n";
import { messages } from "./messages";

const AddFriendDialog = dynamic(
  () => import("./AddFriendDialog").then((module) => module.AddFriendDialog),
  { ssr: false },
);

export function AddFriend(look: ComponentProps<typeof Button>) {
  const t = useT(messages);
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Button {...look} onClick={() => setIsOpen(true)}>
        {t("add")}
      </Button>
      {isOpen && <AddFriendDialog onClose={() => setIsOpen(false)} />}
    </>
  );
}
