"use client";

import {
  type ChangeEvent,
  type ReactNode,
  useEffect,
  useId,
  useState,
} from "react";

import { Button } from "../../components/Button";
import { CheckRow } from "../../components/CheckRow";
import { Dialog } from "../../components/Dialog";
import { Icon, type IconName } from "../../components/Icon";
import { PhotoField } from "../../components/PhotoField";
import { Spinner } from "../../components/Spinner";
import { TextField } from "../../components/TextField";
import { useActions } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group } from "../../lib/client";
import { todayLocal } from "../../lib/clock";
import { LIMITS } from "../../lib/domain/limits";
import { addDays } from "../../lib/domain/schedule";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { RepeatRows } from "./RepeatRows";
import type { DraftApi } from "./useEntryDraft";

interface Props {
  group: Group;
  api: DraftApi;
}

/** The picture of a draft, which so far is only on this device. */
export function usePreview(blobId: string | null): string | null {
  const { readPhoto } = useActions();
  const [shown, show] = useState<{ blobId: string; url: string } | null>(null);
  useEffect(() => {
    if (!blobId) return;
    let url: string | null = null;
    let isGone = false;
    void readPhoto(blobId).then((blob) => {
      if (!blob || isGone) return;
      url = URL.createObjectURL(blob);
      show({ blobId, url });
    });
    return () => {
      isGone = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [blobId, readPhoto]);
  return shown?.blobId === blobId ? (shown?.url ?? null) : null;
}

function usePhotoError(api: DraftApi): string | undefined {
  const t = useT(messages);
  const texts = {
    type: t("photoType"),
    size: t("photoSize"),
    failed: t("photoFailed"),
  };
  const { photoStatus } = api;
  return photoStatus === "idle" || photoStatus === "busy"
    ? undefined
    : texts[photoStatus];
}

function PhotoPart({ group, api }: Props) {
  const { photo } = api.draft;
  const url = usePreview(photo?.kind === "local" ? photo.blobId : null);
  const error = usePhotoError(api);
  const value =
    photo?.kind === "stored"
      ? ({ ...photo, groupId: group.id } as const)
      : url
        ? ({ kind: "local", url } as const)
        : null;
  return (
    <PhotoField
      value={value}
      onPick={(file) => void api.pickPhoto(file)}
      onRemove={() => api.set({ photo: null })}
      busy={api.photoStatus === "busy"}
      error={error}
    />
  );
}

function NotePart({ api }: { api: DraftApi }) {
  const t = useT(messages);
  return (
    <TextField
      label={t("note")}
      name="note"
      multiline
      maxLength={LIMITS.note}
      placeholder={t("notePlaceholder")}
      value={api.draft.note}
      error={
        api.problem?.field === "note"
          ? (api.problemText ?? undefined)
          : undefined
      }
      onChange={(note) => api.set({ note })}
    />
  );
}

export function DatePart({
  api,
  onDone,
}: {
  api: DraftApi;
  onDone?: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const today = todayLocal();
  const { date } = api.draft;
  const field = (
    <TextField
      label={t(onDone ? "otherDate" : "date")}
      name="date"
      type="date"
      value={date}
      error={
        api.problem?.field === "date"
          ? (api.problemText ?? undefined)
          : undefined
      }
      // An emptied field means nothing; the day stays.
      onChange={(next) => next && api.set({ date: next })}
    />
  );
  if (!onDone) return field;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {[today, addDays(today, -1)].map((day) => (
          <Button
            key={day}
            aria-pressed={day === date}
            onClick={() => {
              api.set({ date: day });
              onDone();
            }}
            className={
              day === date
                ? "border-foreground bg-accent-soft inset-ring-1 inset-ring-foreground"
                : ""
            }
          >
            {format.date(day)}
          </Button>
        ))}
      </div>
      {field}
    </div>
  );
}

function ExtraChip({
  icon,
  isSet = false,
  children,
  ...button
}: {
  icon: IconName;
  isSet?: boolean;
  children: ReactNode;
  onClick: () => void;
  "aria-pressed"?: boolean;
  "aria-haspopup"?: "dialog";
  "data-field"?: string;
}) {
  return (
    <button
      type="button"
      {...button}
      className={`chip flex-none whitespace-nowrap focus-visible:-outline-offset-2 ${isSet ? "chip-set" : ""}`}
    >
      <Icon name={icon} size={16} />
      {children}
    </button>
  );
}

/** Opens the camera or the pictures at once; with a photo, it shows it instead. */
function PhotoChip({ api, onOpen }: { api: DraftApi; onOpen: () => void }) {
  const t = useT(messages);
  const id = useId();
  const isBusy = api.photoStatus === "busy";
  if (api.draft.photo)
    return (
      <ExtraChip icon="camera" isSet aria-haspopup="dialog" onClick={onOpen}>
        {t("photo")}
      </ExtraChip>
    );
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void api.pickPhoto(file);
  };
  return (
    <span className="chip relative flex-none has-focus-visible:-outline-offset-2">
      {isBusy ? <Spinner /> : <Icon name="camera" size={16} />}
      <label htmlFor={id}>{t("photo")}</label>
      <input
        id={id}
        type="file"
        accept="image/*"
        onChange={pick}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </span>
  );
}

type Sheet = "date" | "photo" | "note" | "repeat";

function Chips({ group, api }: Props) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const { draft } = api;
  const { date, note, repeat, kind } = draft;
  const photoError = usePhotoError(api);
  const close = () => setSheet(null);
  const opens = (name: Sheet) => ({
    "aria-haspopup": "dialog" as const,
    onClick: () => setSheet(name),
  });

  return (
    <>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
        <ExtraChip
          icon="calendar"
          isSet={date !== todayLocal()}
          data-field="date"
          {...opens("date")}
        >
          <span className="sr-only">{t("date")} </span>
          {format.date(date)}
        </ExtraChip>
        <PhotoChip api={api} onOpen={() => setSheet("photo")} />
        <ExtraChip
          icon="note"
          isSet={note.trim() !== ""}
          data-field="note"
          {...opens("note")}
        >
          {t("note")}
        </ExtraChip>
        {!draft.stored?.ruleId && (
          <ExtraChip icon="repeat" isSet={repeat !== null} {...opens("repeat")}>
            {t(repeat?.every ?? "repeat")}
          </ExtraChip>
        )}
        <ExtraChip
          icon="refund"
          isSet={kind === "refund"}
          aria-pressed={kind === "refund"}
          onClick={() =>
            api.set({ kind: kind === "refund" ? "expense" : "refund" })
          }
        >
          {t("moneyBack")}
        </ExtraChip>
      </div>
      {photoError && (
        <p
          role="alert"
          className="mt-1.5 flex gap-1.5 text-small font-medium text-destructive"
        >
          <Icon name="warning" size={16} />
          {photoError}
        </p>
      )}
      {sheet && (
        <Dialog
          title={t(sheet)}
          onClose={close}
          footer={
            <Button full onClick={close}>
              {c("done")}
            </Button>
          }
        >
          {sheet === "date" && <DatePart api={api} onDone={close} />}
          {sheet === "photo" && <PhotoPart group={group} api={api} />}
          {sheet === "note" && <NotePart api={api} />}
          {sheet === "repeat" && <RepeatRows group={group} api={api} />}
        </Dialog>
      )}
    </>
  );
}

/**
 * Date, photo, note, repeat and money back as chips that open sheets, or as fields one below the other. The date
 * field, and a photo that is there already, stand further up in the panel of the desktop.
 */
export function ExtraFields({
  group,
  api,
  look,
  hidesPhoto = false,
}: Props & { look: "chips" | "fields"; hidesPhoto?: boolean }) {
  const t = useT(messages);
  if (look === "chips") return <Chips group={group} api={api} />;
  return (
    <div className="space-y-5">
      <NotePart api={api} />
      {!hidesPhoto && <PhotoPart group={group} api={api} />}
      {!api.draft.stored?.ruleId && (
        <section>
          <h3 className="mb-1.5 text-small font-semibold">{t("repeat")}</h3>
          <RepeatRows group={group} api={api} />
        </section>
      )}
      <CheckRow
        label={t("moneyBack")}
        hint={t("moneyBackHint")}
        checked={api.draft.kind === "refund"}
        onChange={(isBack) => api.set({ kind: isBack ? "refund" : "expense" })}
      />
    </div>
  );
}
