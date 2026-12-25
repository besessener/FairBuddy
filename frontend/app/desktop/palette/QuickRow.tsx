"use client";

import { useId, useRef, useState } from "react";

import { Icon } from "../../components/Icon";
import { useT } from "../../hooks/i18n";
import { messages } from "./messages";
import { Key, Option, useOptionClicks } from "./Option";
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
      <span className="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-muted-foreground">
        <Icon name="plus" size={16} />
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
        className="h-12 w-full rounded-t-card bg-transparent pr-4 pl-12 text-[0.9375rem] -outline-offset-3"
      />
      <div
        ref={list}
        id={`${id}-list`}
        role="listbox"
        aria-label={t("quickTitle")}
        hidden={!isOpen}
        className="absolute top-full left-2 z-20 mt-1 max-h-80 w-full max-w-[min(28rem,calc(100%-1rem))] overflow-y-auto rounded-card border bg-card p-2 text-left card-lift"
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
            className="flex gap-4 px-3 pt-2 pb-1 text-small text-muted-foreground"
          >
            <span>
              <Key>↵</Key> {t(current.edit ? "save" : "edit")}
            </span>
            {current.edit && (
              <span>
                <Key>⇧ ↵</Key> {t("edit")}
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
