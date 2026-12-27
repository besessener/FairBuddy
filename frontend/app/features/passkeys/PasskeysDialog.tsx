"use client";

import { useEffect, useEffectEvent, useState } from "react";

import { Button } from "../../components/Button";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { Dialog } from "../../components/Dialog";
import { ErrorBlock } from "../../components/ErrorBlock";
import { FormAlert } from "../../components/FormAlert";
import { SkeletonRows } from "../../components/SkeletonRows";
import { Slab } from "../../components/Slab";
import { useAuthCall } from "../../hooks/authCall";
import { useFormat, useT } from "../../hooks/i18n";
import { MAX_PASSKEYS } from "../../lib/auth/cognito";
import { type Passkeys, passkeysOf } from "../../lib/auth/passkey";
import { canUsePasskeys } from "../../lib/auth/passkeyMemory";
import type { Session } from "../../lib/auth/session";
import { announce } from "../../lib/announce";
import { localDay } from "../activity/feed";
import { messages } from "./messages";
import { endOffer } from "./offer";
import { useAddPasskey } from "./useAddPasskey";

type Item = Awaited<ReturnType<Passkeys["list"]>>[number];

/** The passkeys of the account: which there are, one more, one less. */
export function PasskeysDialog({
  session,
  password,
  onCount,
  onEverywhere,
  onClose,
}: {
  session: Session;
  /** Just set, in memory only: with it all other sessions can end, also those that a removed passkey has opened. */
  password?: string;
  /** How many there are, each time it was looked up. */
  onCount?: (count: number) => void;
  /** On to signing out everywhere. */
  onEverywhere?: () => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  const format = useFormat();
  const [passkeys] = useState(() => passkeysOf(session));
  const [items, setItems] = useState<Item[] | "failed" | null>(null);
  /** The one that is about to go, or was. Its row takes the focus back. */
  const [chosen, setChosen] = useState<Item | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  /** What has happened. Here, because a toast would lie on the list. */
  const [note, setNote] = useState("");
  const say = (text: string) => {
    setNote(text);
    announce(text);
  };
  const [isStaying, setIsStaying] = useState(false);
  const removing = useAuthCall();
  const list = Array.isArray(items) ? items : [];
  const isFull = list.length >= MAX_PASSKEYS;
  const canAdd = canUsePasskeys();

  const about = ({ name, addedAt }: Item) => {
    const at = new Date(addedAt).toISOString();
    return {
      // Without a name Cognito says something like "Device-bound Passkey".
      name: /passkey/i.test(name) ? "Passkey" : name,
      date: format.date(localDay(at), "long"),
      time: format.time(at),
    };
  };

  const load = () =>
    passkeys.list().then(
      (found) => {
        setItems(found);
        onCount?.(found.length);
      },
      () => setItems("failed"),
    );
  const start = useEffectEvent(load);
  useEffect(() => {
    // Whoever has seen this needs no offer.
    endOffer(false);
    void start();
  }, []);

  const adding = useAddPasskey(session, passkeys, (text) => {
    setIsStaying(false);
    say(text);
    void load();
  });
  if (adding.question) return adding.question;
  if (chosen && isAsking) {
    const left = list.filter(({ id }) => id !== chosen.id);
    const isLast = left.length === 0;
    const remove = async () => {
      let isAlone = false;
      const isDone = await removing.call(async () => {
        await passkeys.remove(chosen, isLast);
        if (!password) return;
        // Whoever came in with it is still signed in.
        isAlone = await session.renew(password, true).then(
          () => true,
          () => false,
        );
      });
      if (!isDone) return;
      setItems(left);
      onCount?.(left.length);
      setIsAsking(false);
      setIsStaying(!isAlone);
      say(t(isAlone ? "removedAlone" : "removed"));
    };
    return (
      <ConfirmDialog
        title={t("removeTitle")}
        body={
          <p className="wrap-anywhere">
            {t(isLast ? "removeLast" : "removeBody", about(chosen))}
          </p>
        }
        confirm={t("remove")}
        busy={removing.isBusy}
        error={removing.error ?? undefined}
        onConfirm={() => void remove()}
        onClose={() => setIsAsking(false)}
      />
    );
  }
  return (
    <Dialog
      title={t("title")}
      onClose={onClose}
      footer={
        canAdd && (
          <Slab
            icon="plus"
            busy={adding.isBusy}
            aria-disabled={isFull || undefined}
            data-focus-first={chosen ? undefined : ""}
            onClick={() => {
              if (!isFull) adding.add();
            }}
          >
            {t(isFull ? "full" : "add")}
          </Slab>
        )
      }
    >
      <p>{t(canAdd ? "body" : "notHere")}</p>
      {canAdd && <p className="text-meta text-muted">{t("ownDevice")}</p>}
      {note && (
        <div className="bleed mt-3 bg-wash px-(--m) py-3">
          <p>{note}</p>
          {isStaying && onEverywhere && (
            <Button onClick={onEverywhere}>{t("everywhere")}</Button>
          )}
        </div>
      )}
      {items === "failed" ? (
        <ErrorBlock
          title={t("loadFailed")}
          onRetry={() => {
            setItems(null);
            void load();
          }}
        />
      ) : !items ? (
        <SkeletonRows rows={1} />
      ) : items.length === 0 ? (
        <p className="pt-4 text-muted">{t("none")}</p>
      ) : (
        <ul className="mt-2 divide-y">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex min-h-15 flex-wrap items-center gap-x-3 py-2"
            >
              <div className="min-w-0 flex-[1_1_10rem]">
                <p className="font-medium wrap-anywhere">{about(item).name}</p>
                <p className="text-meta text-muted">
                  {item.isHere && `${t("thisDevice")} · `}
                  {t("addedOn", about(item))}
                </p>
              </div>
              <Button
                variant="danger"
                aria-label={t("removeOf", about(item))}
                data-focus-first={item.id === chosen?.id ? "" : undefined}
                onClick={() => {
                  setChosen(item);
                  removing.clear();
                  setIsAsking(true);
                }}
              >
                {t("remove")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {list.some(({ isHere }) => !isHere) && (
        <p className="pt-2 text-meta text-muted">{t("notSure")}</p>
      )}
      <FormAlert text={adding.error} />
    </Dialog>
  );
}
