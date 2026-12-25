"use client";

import { useEffect, useRef, useState } from "react";

import { Slab } from "../../components/Slab";
import { Dialog } from "../../components/Dialog";
import { GroupMark } from "../../components/GroupMark";
import { Icon } from "../../components/Icon";
import { SelectField } from "../../components/SelectField";
import { TextField } from "../../components/TextField";
import { useActions, useAppState, useHome } from "../../hooks/data";
import { useFormat, useT } from "../../hooks/i18n";
import { useOnlineOnly } from "../../hooks/online";
import { useGo } from "../../hooks/screen";
import type { Color } from "../../lib/client";
import { currencyOfLocales } from "../../lib/domain/regions";
import { defaultColor } from "../../lib/domain/limits";
import { haptic } from "../../lib/haptics";
import { common } from "../../lib/i18n/messages";
import { closeOverlay } from "../../lib/navigate";
import { newProfile } from "../../lib/newProfile";
import { ulid } from "../../lib/ulid";
import { groupsUrl, groupUrl } from "../../lib/urls";
import { textError, toMembers } from "../member/people";
import { usePeople } from "../member/PeopleField";
import { currencyOptions, likelyCurrencies } from "./currencies";
import { emojiFor } from "./look";
import { LookPicker } from "./LookPicker";
import { messages } from "./messages";
import { useLocalPhoto } from "./usePicture";

const NAME_ERRORS = {
  required: "nameMissing",
  length: "nameLong",
  characters: "nameBad",
} as const;
const MY_NAME_ERRORS = {
  ...NAME_ERRORS,
  required: "meMissing",
  length: "meLong",
} as const;

interface Props {
  preset?: { name: string; emoji: string };
  onClose: () => void;
}

/** Only the profile tells whether to ask for a name and which currency to start with. */
export function NewGroupDialog(props: Props) {
  return useHome().status === "ready" ? <Form {...props} /> : null;
}

function Form({ preset, onClose }: Props) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const go = useGo();
  const { createGroup, putProfile, setGroupImage } = useActions();
  const { blocked, guard } = useOnlineOnly();
  const profile = useAppState((state) => state.profile);
  const groups = useAppState((state) => state.groups);

  const [id] = useState(ulid);
  const [name, setName] = useState(preset?.name ?? "");
  const [myName, setMyName] = useState("");
  const [emoji, setEmoji] = useState<string | null>(preset?.emoji ?? null);
  const [color, setColor] = useState<Color>(() => defaultColor(id));
  const [photo, setPhoto] = useLocalPhoto();
  const [currency, setCurrency] = useState(
    () => profile?.currency ?? currencyOfLocales(navigator.languages),
  );
  const [errors, setErrors] = useState<{ name?: string; me?: string }>({});
  const [picking, setPicking] = useState(false);
  const nameField = useRef<HTMLInputElement>(null);
  const myNameField = useRef<HTMLInputElement>(null);

  // What somebody types takes the place of "Trip".
  const hasPreset = preset !== undefined;
  useEffect(() => {
    if (hasPreset) nameField.current?.select();
  }, [hasPreset]);

  const me = profile?.name ?? myName;
  const { take, focus, field } = usePeople({
    group: null,
    present: me ? [me] : [],
    onDone: () => guard(() => void create()),
  });
  const mark = {
    emoji: emoji ?? emojiFor(name),
    color,
    imageUrl: photo?.url ?? null,
  };

  async function create() {
    const nameWrong = textError("groupName", name);
    const meWrong = textError("name", me);
    setErrors({
      name: nameWrong ? t(NAME_ERRORS[nameWrong]) : undefined,
      me: meWrong ? t(MY_NAME_ERRORS[meWrong]) : undefined,
    });
    if (nameWrong || meWrong) {
      haptic("rejected");
      (nameWrong ? nameField : myNameField).current?.focus();
      return;
    }
    const people = take();
    if (!people) return;
    if (!profile)
      putProfile({
        ...newProfile(me.trim(), navigator.languages),
        currency,
      });
    createGroup({
      id,
      name: name.trim(),
      emoji: mark.emoji,
      color,
      currency,
      me: { id: ulid(), name: me.trim() },
      members: toMembers(people),
    });
    if (photo) setGroupImage(id, photo.jpeg);
    haptic("saved");
    // Opened by its address: that page is left first, or Back would open the form again.
    if (new URLSearchParams(location.search).has("create"))
      await closeOverlay(groupsUrl());
    await go(groupUrl({ g: id }));
  }

  if (picking) {
    return (
      <Dialog
        key="look"
        title={t("look")}
        onClose={() => setPicking(false)}
        onBack={() => setPicking(false)}
        footer={
          <Slab icon="check" onClick={() => setPicking(false)}>
            {c("done")}
          </Slab>
        }
      >
        <LookPicker
          mark={mark}
          photo={photo && { kind: "local", url: photo.url }}
          onEmoji={setEmoji}
          onColor={setColor}
          onPhoto={setPhoto}
        />
      </Dialog>
    );
  }

  return (
    <Dialog
      key="group"
      title={t("title")}
      onClose={onClose}
      footer={
        <Slab
          aria-disabled={blocked}
          onClick={() => guard(() => void create())}
        >
          {t("create")}
        </Slab>
      }
    >
      <div className="stack-5">
        <form
          noValidate
          className="flex flex-wrap items-start gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            // Enter goes from field to field; in the empty last one it creates the group.
            const isName = document.activeElement === nameField.current;
            if (isName && !profile) myNameField.current?.focus();
            else focus();
          }}
        >
          <button
            type="button"
            aria-label={t("changeLook")}
            title={t("changeLook")}
            onClick={() => setPicking(true)}
            className="relative mt-2"
          >
            <GroupMark group={mark} size={64} />
            <span className="absolute right-0 bottom-0 grid size-6 place-items-center rounded-tl rounded-br bg-ink text-ground">
              <Icon name="edit" size={16} />
            </span>
          </button>
          <div className="min-w-0 flex-[1_1_8rem]">
            <TextField
              data-focus-first=""
              ref={
                nameField as React.Ref<HTMLInputElement | HTMLTextAreaElement>
              }
              label={t("name")}
              name="group"
              value={name}
              placeholder={t("namePlaceholder")}
              autoComplete="off"
              maxLength={60}
              error={errors.name}
              onChange={(value) => {
                setName(value);
                setErrors({ ...errors, name: undefined });
              }}
            />
          </div>
          {!profile && (
            <div className="mt-2 w-full">
              <TextField
                ref={
                  myNameField as React.Ref<
                    HTMLInputElement | HTMLTextAreaElement
                  >
                }
                label={t("me")}
                name="me"
                value={myName}
                autoComplete="given-name"
                maxLength={40}
                error={errors.me}
                onChange={(value) => {
                  setMyName(value);
                  setErrors({ ...errors, me: undefined });
                }}
              />
            </div>
          )}
          {/* Lets Enter submit a form with two fields. */}
          <button type="submit" hidden />
        </form>
        {field}
        <SelectField
          label={t("currency")}
          name="currency"
          value={currency}
          onChange={setCurrency}
          options={currencyOptions(
            likelyCurrencies(
              profile?.currency ?? currencyOfLocales(navigator.languages),
              Object.values(groups),
            ),
            format.currencyName,
            { likely: t("likely"), all: t("all") },
          )}
        />
      </div>
    </Dialog>
  );
}
