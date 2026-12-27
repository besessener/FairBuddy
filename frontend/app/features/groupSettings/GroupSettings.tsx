"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { ActionRow } from "../../components/ActionRow";
import { CheckRow } from "../../components/CheckRow";
import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import { SelectField } from "../../components/SelectField";
import { useActions, useAppState, useGroup, useMode } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Group } from "../../lib/client";
import { isOwner } from "../../lib/groupList";
import { showToast } from "../../lib/toast";
import { currencyOptions, likelyCurrencies } from "../newGroup/currencies";
import { Card } from "./Card";
import { EndDialog } from "./EndDialog";
import { messages } from "./messages";
import { People } from "./People";
import { SavedField } from "./SavedField";
import { useExport } from "./useExport";

const LookDialog = dynamic(
  () => import("./LookDialog").then((module) => module.LookDialog),
  { ssr: false },
);
const SplitDialog = dynamic(
  () => import("./SplitDialog").then((module) => module.SplitDialog),
  { ssr: false },
);
const SPLITS = {
  equal: "splitEqual",
  shares: "splitShares",
  percent: "splitPercent",
} as const;

function Basics({ group }: { group: Group }) {
  const t = useT(messages);
  const format = useFormat();
  const { updateGroup, renameMember } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const groups = useAppState((state) => state.groups);
  const [open, setOpen] = useState<"look" | "split" | null>(null);
  const me = group.members.find(({ id }) => id === group.me);
  const isLocked = group.entryCount > 0 || group.ruleCount > 0;
  const { currency } = group;

  return (
    <Card id="basics" title={t("group")} hideTitle>
      <div className="stack-5 pb-5">
        <div className="flex items-start gap-3">
          <button
            type="button"
            aria-label={t("changeLook")}
            title={t("changeLook")}
            aria-disabled={blocked}
            onClick={() => guard(() => setOpen("look"))}
            className="relative mt-1.5 flex-none"
          >
            <GroupMark group={group} size={64} />
            <span className="absolute right-0 bottom-0 grid size-6 place-items-center rounded-tl rounded-br bg-ink text-ground">
              <Icon name="edit" size={16} />
            </span>
          </button>
          <div className="min-w-0 flex-1">
            <SavedField
              field="groupName"
              label={t("name")}
              stored={group.name}
              errors={{ required: t("nameMissing"), length: t("nameLong") }}
              onSave={(name) => updateGroup(group.id, { name })}
            />
          </div>
        </div>
        {me && (
          <SavedField
            field="name"
            label={t("me")}
            stored={me.name}
            errors={{ required: t("meMissing"), length: t("meLong") }}
            onSave={(name) => renameMember(group.id, me.id, name)}
          />
        )}
        {!isLocked && (
          <SelectField
            label={t("currency")}
            name="currency"
            value={currency}
            onChange={(next) =>
              guard(() => {
                const { undo } = updateGroup(group.id, { currency: next });
                showToast({ text: t("saved"), undo: undo ?? undefined });
              })
            }
            options={currencyOptions(
              likelyCurrencies(currency, Object.values(groups)),
              format.currencyName,
              { likely: t("likely"), all: t("all") },
            )}
          />
        )}
      </div>
      {isLocked && (
        <dl className="py-2.5">
          <div className="flex flex-wrap justify-between gap-x-3">
            <dt className="font-medium">{t("currency")}</dt>
            <dd>
              {currency} · {format.currencyName(currency)}
            </dd>
            <dd className="basis-full text-meta text-muted">{t("locked")}</dd>
          </div>
        </dl>
      )}
      <ActionRow
        title={t("split")}
        value={t(SPLITS[group.defaultSplit.mode])}
        hint={t("splitHint")}
        aria-haspopup="dialog"
        aria-disabled={blocked}
        onClick={() => guard(() => setOpen("split"))}
      />
      {open === "look" && (
        <LookDialog group={group} onClose={() => setOpen(null)} />
      )}
      {open === "split" && (
        <SplitDialog group={group} onClose={() => setOpen(null)} />
      )}
    </Card>
  );
}

function Export({ group }: { group: Group }) {
  const t = useT(messages);
  const { entries, complete } = useGroup(group.id);
  const { blocked, guard } = useOnlineOnly();
  const { busy, saveTable, saveCopy } = useExport(group);
  return (
    <Card id="export" title={t("export")}>
      <ActionRow
        title={t("csv")}
        icon="download"
        busy={!complete || busy === "csv"}
        aria-disabled={!complete || busy !== null || undefined}
        onClick={() => {
          if (complete && !busy) void saveTable(entries);
        }}
      />
      <ActionRow
        title={t("backup")}
        hint={t("backupHint")}
        icon="download"
        busy={busy === "backup"}
        aria-disabled={blocked ?? (busy !== null || undefined)}
        onClick={() =>
          guard(() => {
            if (!busy) void saveCopy();
          })
        }
      />
    </Card>
  );
}

function Mine({ group }: { group: Group }) {
  const t = useT(messages);
  const { linkGroup } = useActions();
  const { guard } = useOnlineOnly();
  const canMute = useMode() === "cloud" && process.env.NEXT_PUBLIC_PUSH_KEY;
  return (
    <Card id="mine" title={t("mine")}>
      <CheckRow
        kind="switch"
        label={t("pin")}
        checked={group.pinned}
        onChange={(pinned) => guard(() => void linkGroup(group.id, { pinned }))}
      />
      {canMute && (
        <CheckRow
          kind="switch"
          label={t("mute")}
          hint={t("muteHint")}
          // A group that this device has kept from before does not have it yet.
          checked={Boolean(group.muted)}
          onChange={(muted) => guard(() => void linkGroup(group.id, { muted }))}
        />
      )}
      <CheckRow
        kind="switch"
        label={t("archive")}
        hint={t("archiveHint")}
        checked={group.archived}
        onChange={(archived) =>
          guard(() => void linkGroup(group.id, { archived }))
        }
      />
    </Card>
  );
}

function End({ group }: { group: Group }) {
  const t = useT(messages);
  const { blocked, guard } = useOnlineOnly();
  const [open, setOpen] = useState<"leave" | "delete" | null>(null);
  return (
    <Card id="end" title={t("end")}>
      <ActionRow
        danger
        title={t("leave")}
        aria-haspopup="dialog"
        aria-disabled={blocked}
        onClick={() => guard(() => setOpen("leave"))}
      />
      {isOwner(group) && (
        <ActionRow
          danger
          title={t("delete")}
          aria-haspopup="dialog"
          aria-disabled={blocked}
          onClick={() => guard(() => setOpen("delete"))}
        />
      )}
      {open && (
        <EndDialog group={group} end={open} onClose={() => setOpen(null)} />
      )}
    </Card>
  );
}

/** The settings of a group. The page around it brings the heading of level one. */
export function GroupSettings({ group }: { group: Group }) {
  const t = useT(messages);
  const { online } = useOnlineOnly();
  return (
    <div className="max-w-2xl stack-8 pt-2 pb-6">
      {!online && (
        <p
          role="status"
          className="flex items-center gap-2 text-meta text-muted"
        >
          <Icon name="offline" size={16} />
          {t("offline")}
        </p>
      )}
      <Basics group={group} />
      <People group={group} />
      <Export group={group} />
      <Mine group={group} />
      <End group={group} />
    </div>
  );
}
