"use client";

import { useState } from "react";

import { Slab } from "../../components/Slab";
import { SlabLink } from "../../components/SlabLink";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { TextField } from "../../components/TextField";
import { useActions } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import type { Group, Member } from "../../lib/client";
import { ApiError } from "../../lib/data/retry";
import { LIMITS } from "../../lib/domain/limits";
import { errorKey, errors } from "../../lib/i18n/errors";
import { common } from "../../lib/i18n/messages";
import { showToast } from "../../lib/toast";
import { groupUrl } from "../../lib/urls";
import { textError } from "../member/people";
import { paymentOf } from "./members";
import { messages } from "./messages";

interface Props {
  group: Group;
  member: Member;
  onClose: () => void;
}

export function RenameDialog({ group, member, onClose }: Props) {
  const t = useT(messages);
  const c = useT(common);
  const { renameMember } = useActions();
  const [name, setName] = useState(member.name);
  const [error, setError] = useState<string>();

  const save = () => {
    const wrong = textError("name", name);
    if (wrong) {
      const texts = {
        required: "meMissing",
        length: "meLong",
        characters: "badName",
      } as const;
      setError(t(texts[wrong]));
      return;
    }
    if (name.trim() !== member.name) {
      const { undo } = renameMember(group.id, member.id, name.trim());
      showToast({ text: t("saved"), undo: undo ?? undefined });
    }
    onClose();
  };

  return (
    <Dialog
      size="ask"
      title={t("renameTitle", { name: member.name })}
      onClose={onClose}
      footer={
        <Slab icon="check" onClick={save}>
          {c("save")}
        </Slab>
      }
    >
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          save();
        }}
      >
        <TextField
          label={t("newName")}
          name="member"
          value={name}
          autoComplete="off"
          maxLength={LIMITS.name}
          error={error}
          onChange={(text) => {
            setName(text);
            setError(undefined);
          }}
        />
      </form>
    </Dialog>
  );
}

/** Why the spot cannot go yet, and the way there. */
export function SettleFirstDialog({ group, member, onClose }: Props) {
  const t = useT(messages);
  const { name } = member;
  const payment = paymentOf(group, member.id);
  return (
    <Dialog
      size="ask"
      title={t("settleFirst", { name })}
      onClose={onClose}
      footer={
        <SlabLink
          href={groupUrl({
            g: group.id,
            view: "settings",
            settle: true,
            payer: payment?.from,
            payee: payment?.to,
          })}
          overlay="push"
        >
          {t("settleUp")}
        </SlabLink>
      }
    >
      <p>{t("settleBody", { name })}</p>
    </Dialog>
  );
}

export function RemoveDialog({ group, member, onClose }: Props) {
  const t = useT(messages);
  const c = useT(common);
  const e = useT(errors);
  const { run } = useActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { name } = member;

  const remove = async () => {
    setBusy(true);
    try {
      await run((client) => client.removeMember(group.id, member.id), group.id);
      showToast({ text: t("removed", { name }) });
      onClose();
    } catch (reason) {
      setError(
        e(errorKey(reason instanceof ApiError ? reason.code : "internal")),
      );
      setBusy(false);
    }
  };

  return (
    <ConfirmDialog
      title={t("removeTitle", { name })}
      body={t(member.account ? "removeAccount" : "removeSpot", { name })}
      confirm={c("remove")}
      busy={busy}
      error={error}
      onConfirm={remove}
      onClose={onClose}
    />
  );
}
