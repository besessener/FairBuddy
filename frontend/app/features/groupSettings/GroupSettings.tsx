"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

import { CheckRow } from "../../components/CheckRow";
import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import { SelectField } from "../../components/SelectField";
import { Spinner } from "../../components/Spinner";
import { useActions, useAppState, useGroup } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import type { Group } from "../../lib/client";
import { showToast } from "../../lib/toast";
import { currencyOptions, likelyCurrencies } from "../newGroup/currencies";
import { Card, ROW } from "./Card";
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
const LeaveDialog = dynamic(
  () => import("./EndDialogs").then((module) => module.LeaveDialog),
  { ssr: false },
);
const DeleteDialog = dynamic(
  () => import("./EndDialogs").then((module) => module.DeleteDialog),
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
    <Card id="basics" title={t("group")}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-start gap-3">
          <button
            type="button"
            aria-label={t("changeLook")}
            title={t("changeLook")}
            aria-disabled={blocked}
            onClick={() => guard(() => setOpen("look"))}
            className="pressable relative mt-3.5 rounded-card"
          >
            <GroupMark group={group} size={64} />
            <span className="absolute -right-1.5 -bottom-1.5 grid size-6 place-items-center rounded-full border border-control-border bg-card">
              <Icon name="edit" size={16} />
            </span>
          </button>
          <div className="min-w-0 flex-[1_1_8rem]">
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
        {isLocked ? (
          <dl>
            <dt className="text-small font-semibold">{t("currency")}</dt>
            <dd className="text-body">
              {currency} · {format.currencyName(currency)}
              <span className="block text-small text-muted-foreground">
                {t("locked")}
              </span>
            </dd>
          </dl>
        ) : (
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
        <div className="border-t pt-2">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-disabled={blocked}
            onClick={() => guard(() => setOpen("split"))}
            className={ROW}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-small font-semibold">
                {t("split")}
              </span>
              {t(SPLITS[group.defaultSplit.mode])}
              <span className="block text-small text-muted-foreground">
                {t("splitHint")}
              </span>
            </span>
            <Icon name="forward" />
          </button>
        </div>
      </div>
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
      <div className="divide-y">
        <div>
          <button
            type="button"
            aria-disabled={!complete || busy !== null || undefined}
            onClick={() => {
              if (complete && !busy) void saveTable(entries);
            }}
            className={ROW}
          >
            {complete && busy !== "csv" ? (
              <Icon name="download" />
            ) : (
              <Spinner />
            )}
            {t("csv")}
          </button>
        </div>
        <div>
          <button
            type="button"
            aria-disabled={blocked ?? (busy !== null || undefined)}
            onClick={() =>
              guard(() => {
                if (!busy) void saveCopy();
              })
            }
            className={ROW}
          >
            {busy === "backup" ? <Spinner /> : <Icon name="download" />}
            <span className="min-w-0 flex-1">
              {t("backup")}
              <span className="block text-small text-muted-foreground">
                {t("backupHint")}
              </span>
            </span>
          </button>
        </div>
      </div>
    </Card>
  );
}

function Mine({ group }: { group: Group }) {
  const t = useT(messages);
  const { linkGroup } = useActions();
  const { guard } = useOnlineOnly();
  return (
    <Card id="mine" title={t("mine")}>
      <div className="divide-y">
        <CheckRow
          kind="switch"
          label={t("pin")}
          checked={group.pinned}
          onChange={(pinned) =>
            guard(() => void linkGroup(group.id, { pinned }))
          }
        />
        <CheckRow
          kind="switch"
          label={t("archive")}
          hint={t("archiveHint")}
          checked={group.archived}
          onChange={(archived) =>
            guard(() => void linkGroup(group.id, { archived }))
          }
        />
      </div>
    </Card>
  );
}

function End({ group }: { group: Group }) {
  const t = useT(messages);
  const { blocked, guard } = useOnlineOnly();
  const [open, setOpen] = useState<"leave" | "delete" | null>(null);
  const isOwner = group.members.some(
    ({ id, owner }) => owner && id === group.me,
  );
  return (
    <Card id="end" title={t("end")}>
      <div className="divide-y">
        <div>
          <button
            type="button"
            aria-haspopup="dialog"
            aria-disabled={blocked}
            onClick={() => guard(() => setOpen("leave"))}
            className={ROW}
          >
            <Icon name="arrow" />
            {t("leave")}
          </button>
        </div>
        {isOwner && (
          <div>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-disabled={blocked}
              onClick={() => guard(() => setOpen("delete"))}
              className={`${ROW} text-destructive`}
            >
              <Icon name="trash" />
              {t("delete")}
            </button>
          </div>
        )}
      </div>
      {open === "leave" && (
        <LeaveDialog group={group} onClose={() => setOpen(null)} />
      )}
      {open === "delete" && (
        <DeleteDialog group={group} onClose={() => setOpen(null)} />
      )}
    </Card>
  );
}

/** The settings of a group. The page around it brings the heading of level one. */
export function GroupSettings({ group }: { group: Group }) {
  const t = useT(messages);
  const { online } = useOnlineOnly();
  return (
    <div className="max-w-2xl space-y-4 py-4">
      {!online && (
        <p role="status" className="flex gap-2 text-small">
          <Icon name="offline" />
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
