"use client";

import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { Icon } from "../../components/Icon";
import { useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import { pushHost } from "../../lib/host";
import { pushLayer } from "../../lib/navigate";
import { keysSoFar, takeKeys } from "../early";
import { messages } from "./messages";
import { Enter, Key, Option, useOptionClicks } from "./Option";
import { move } from "./search";
import type { Item } from "./useAdd";
import { useItems } from "./useItems";

/** Goes everywhere, does everything, and adds an expense from one line. */
export function Palette({ onClose }: { onClose: () => void }) {
  const t = useT(messages);
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(keysSoFar);
  const [active, setActive] = useState(0);
  const { sections, completion } = useItems(text);
  const items = sections.flatMap((section) => section.items);
  const index = Math.min(active, items.length - 1);
  const current = items[index];
  const optionId = (item: Item) => `${id}-${item.key}`;

  const onLeave = useEffectEvent(onClose);
  const choose = (item: Item | undefined, inEditor = false) => {
    if (!item) return;
    if (item.line !== undefined) {
      setText(item.line);
      setActive(0);
      return;
    }
    onClose();
    // The dialog gives its history entry back first; only then may something else open.
    const act = (inEditor && item.edit) || item.run;
    setTimeout(() => act?.());
  };
  useOptionClicks(list, items, choose);

  useLayoutEffect(() => {
    const element = dialog.current!;
    const onClick = (event: Event) => {
      if (event.target === element) onLeave();
    };
    const onCancel = (event: Event) => {
      event.preventDefault();
      onLeave();
    };
    element.showModal();
    takeKeys();
    const removeHost = pushHost(element);
    const removeLayer = pushLayer(() => onLeave());
    element.addEventListener("click", onClick);
    element.addEventListener("cancel", onCancel);
    return () => {
      element.removeEventListener("click", onClick);
      element.removeEventListener("cancel", onCancel);
      removeLayer();
      removeHost();
      element.close();
    };
  }, []);

  const activeId = current && optionId(current);
  useEffect(() => {
    if (activeId) {
      document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
    }
  }, [activeId]);

  const count = items.length;
  const result =
    count === 0
      ? t("none", { query: text })
      : (current?.key === "add" && current.label) || t("results", { count });
  useEffect(() => {
    if (!text) return;
    const timer = setTimeout(() => announce(result), 500);
    return () => clearTimeout(timer);
  }, [text, result]);

  return (
    <dialog
      ref={dialog}
      aria-label={t("title")}
      className="raised sheet mx-auto mt-[12vh] mb-auto max-h-[76vh] w-full max-w-160 flex-col overflow-hidden p-0 open:flex"
    >
      <div className="flex flex-none items-center gap-3 border-b px-4">
        <span className="text-muted">
          <Icon name="search" />
        </span>
        <input
          type="text"
          role="combobox"
          aria-label={t("title")}
          aria-expanded="true"
          aria-controls={`${id}-list`}
          aria-activedescendant={activeId}
          aria-autocomplete="list"
          autoComplete="off"
          spellCheck={false}
          placeholder={t("placeholder")}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            const next = move(index, event.key, count);
            if (next !== null) {
              event.preventDefault();
              setActive(next);
            } else if (event.key === "Enter") {
              event.preventDefault();
              choose(current, event.shiftKey);
            } else if (event.key === "Tab" && !event.shiftKey) {
              const line = current?.line ?? completion;
              if (line === undefined) return;
              event.preventDefault();
              setText(line);
              setActive(0);
            }
          }}
          className="h-14 min-w-0 flex-1 bg-transparent text-go font-medium outline-none"
        />
      </div>
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={t("title")}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2"
      >
        {sections.map(({ title, items: some }) => (
          <ul
            key={title}
            role="group"
            aria-label={title}
            className="mb-2 last:mb-0"
          >
            <li
              role="presentation"
              aria-hidden="true"
              className="px-4 pt-2 pb-1 text-meta text-muted"
            >
              {title}
            </li>
            {some.map((item) => (
              <Option
                key={item.key}
                id={optionId(item)}
                item={item}
                isActive={item === current}
              />
            ))}
          </ul>
        ))}
        {count === 0 && (
          <div className="px-4 py-6">
            <p className="font-medium">{t("none", { query: text })}</p>
            <p className="mt-1 text-meta text-muted">{t("noneHint")}</p>
          </div>
        )}
      </div>
      <p
        aria-hidden="true"
        className="flex flex-none items-center justify-end gap-6 border-t px-4 py-2.5 text-meta text-muted"
      >
        <span className="flex items-center gap-1.5">
          <Key>
            <Enter />
          </Key>
          {t(
            current?.key !== "add" ? "choose" : current.edit ? "save" : "edit",
          )}
        </span>
        {current?.edit && (
          <span className="flex items-center gap-1.5">
            <Key>
              Shift <Enter />
            </Key>
            {t("edit")}
          </span>
        )}
      </p>
    </dialog>
  );
}
