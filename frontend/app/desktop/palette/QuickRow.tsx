"use client";

import { useId, useRef, useState } from "react";

import { Icon } from "../../components/Icon";
import { useT } from "../../hooks/i18n";
import { LINE_FIELD } from "../looks";
import { messages } from "./messages";
import { Enter, Key, Option, useOptionClicks } from "./Option";
import { move } from "./search";
import { type Item, useAdd } from "./useAdd";

/** The first row of the ledger: one line, Enter, and the next one. */
export function QuickRow() {
  const t = useT(messages);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [isHere, setHere] = useState(false);
  const { sections, completion } = useAdd(text);
  const found = sections.flatMap((section) => section.items);
  // Without this, Enter would do nothing and nobody would know why.
  const missing: Item = {
    key: "missing",
    label: t("noAmount"),
    mark: <Icon name="edit" size={16} />,
  };
  const items = found.length === 0 && text.trim() ? [missing] : found;
  const current = items[Math.min(active, items.length - 1)];
  const isOpen = isHere && items.length > 0;
  const optionId = (item: Item) => `${id}-${item.key}`;

  const type = (line: string) => {
    setText(line);
    setActive(0);
  };
  const choose = (item: Item | undefined, inEditor = false) => {
    if (!item || item === missing) return;
    type(item.line ?? "");
    if (item.line === undefined) ((inEditor && item.edit) || item.run)?.();
  };
  useOptionClicks(list, items, choose);

  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-0 grid place-items-center">
        <Icon name="plus" />
      </span>
      <input
        type="text"
        role="combobox"
        aria-label={t("quickTitle")}
        aria-expanded={isOpen}
        aria-controls={`${id}-list`}
        aria-activedescendant={isOpen && current ? optionId(current) : ""}
        aria-autocomplete="list"
        autoComplete="off"
        spellCheck={false}
        placeholder={t("quickPlaceholder")}
        value={text}
        onFocus={() => setHere(true)}
        onBlur={() => setHere(false)}
        onChange={(event) => type(event.target.value)}
        onKeyDown={(event) => {
          const { key } = event;
          if (event.nativeEvent.isComposing) return;
          const next = move(active, key, items.length);
          const finished =
            key === "Tab" && !event.shiftKey
              ? (current?.line ?? completion)
              : undefined;
          if (next !== null) setActive(next);
          else if (finished !== undefined) type(finished);
          else if (key === "Enter") choose(current, event.shiftKey);
          else if (key === "Escape" && text) type("");
          else return;
          event.preventDefault();
        }}
        className={`${LINE_FIELD} h-12 pr-8 pl-16`}
      />
      <span className="pointer-events-none absolute inset-y-0 right-1 grid place-items-center text-muted">
        <Enter />
      </span>
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={t("quickTitle")}
        hidden={!isOpen}
        className="raised absolute inset-x-0 top-full z-20 max-h-80 overflow-y-auto py-1"
      >
        {items.map((item) => (
          <Option
            key={item.key}
            id={optionId(item)}
            item={item}
            isActive={item === current}
          />
        ))}
        {current?.key === "add" && (
          <p
            role="presentation"
            aria-hidden="true"
            className="flex justify-end gap-6 px-4 pt-1 pb-1.5 text-meta text-muted"
          >
            <span className="flex items-center gap-1.5">
              <Key>
                <Enter />
              </Key>
              {t(current.edit ? "save" : "edit")}
            </span>
            {current.edit && (
              <span className="flex items-center gap-1.5">
                <Key>
                  Shift <Enter />
                </Key>
                {t("edit")}
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
