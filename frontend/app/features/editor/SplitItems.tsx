"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { Money } from "../../components/Money";
import { Stepper } from "../../components/Stepper";
import { TextField } from "../../components/TextField";
import { useFormat, useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Group, Member, MemberId } from "../../lib/client";
import { LIMITS } from "../../lib/domain/limits";
import {
  type ItemDraft,
  itemsRest,
  itemsSum,
  newItem,
  parsePart,
  peopleOf,
  tapItem,
  withReceipt,
  withUnits,
} from "../../lib/forms/draft";
import { readReceipt } from "../../lib/forms/receiptText";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import type { DraftApi } from "./useEntryDraft";

interface Props {
  group: Group;
  api: DraftApi;
}

const useNames = (group: Group) => {
  const c = useT(common);
  return ({ id, name }: Member) => (id === group.me ? c("you") : name);
};

function useItems(api: DraftApi) {
  const { split } = api.draft;
  const save = (items: ItemDraft[]) => api.set({ split: { ...split, items } });
  return {
    items: split.items,
    save,
    change: (changed: ItemDraft) =>
      save(
        split.items.map((item) => (item.id === changed.id ? changed : item)),
      ),
  };
}

/** Rows of name and price. Enter goes from the name to the price, and from there to the next item. */
function ItemFields({ api, onPaste }: { api: DraftApi; onPaste: () => void }) {
  const t = useT(messages);
  const { items, save, change } = useItems(api);
  const list = useRef<HTMLUListElement>(null);

  const focusLast = () =>
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLInputElement>("li:last-child input")
        ?.focus(),
    );
  const add = () => {
    if (items.length >= LIMITS.items) return;
    save([...items, newItem()]);
    focusLast();
  };
  const onEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter" || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    const fields = [
      ...(list.current?.querySelectorAll<HTMLInputElement>("input") ?? []),
    ];
    const next = fields[fields.indexOf(event.currentTarget) + 1];
    if (next) next.focus();
    else add();
  };

  return (
    <div>
      <ul ref={list} className="space-y-2">
        {items.map((item, index) => {
          const number = String(index + 1);
          return (
            <li key={item.id} className="flex items-center gap-2">
              <input
                data-field={index === 0 ? "split" : undefined}
                aria-label={t("itemName", { number })}
                placeholder={t("itemName", { number })}
                value={item.name}
                maxLength={LIMITS.itemName}
                autoComplete="off"
                enterKeyHint="next"
                onChange={(event) =>
                  change({ ...item, name: event.target.value })
                }
                onKeyDown={onEnter}
                className="field min-h-12 min-w-0 flex-1 py-2"
              />
              <input
                aria-label={t("itemPrice", { number })}
                placeholder="0"
                value={item.price}
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="next"
                onChange={(event) =>
                  change({ ...item, price: event.target.value })
                }
                onKeyDown={onEnter}
                className="field min-h-12 w-24 flex-none py-2 text-right tabular-nums"
              />
              <IconButton
                icon="close"
                label={t("removeItem", {
                  name: item.name || t("unnamed", { number }),
                })}
                onClick={() => save(items.filter((other) => other !== item))}
                className="-mx-1.5"
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-2 flex flex-wrap justify-between gap-x-2">
        <Button variant="quiet" icon="plus" onClick={add} className="-ml-3">
          {t("addItem")}
        </Button>
        <Button variant="quiet" icon="note" onClick={onPaste} className="-mr-3">
          {t("paste")}
        </Button>
      </div>
    </div>
  );
}

function PasteReceipt({ api, onDone }: { api: DraftApi; onDone: () => void }) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const [text, setText] = useState("");
  const [isEmpty, setIsEmpty] = useState(false);

  const add = () => {
    const receipt = readReceipt(text, api.draft.currency);
    if (receipt.items.length === 0) return setIsEmpty(true);
    const { split, amount } = withReceipt(api.draft, receipt, format.separator);
    api.set({ split, amount });
    announce(t("pastedCount", { count: receipt.items.length }));
    onDone();
  };
  return (
    <div className="space-y-3">
      <TextField
        label={t("pasteLabel")}
        name="receipt"
        multiline
        value={text}
        placeholder={"2 x Cola 7,00\nPizza 11,50"}
        hint={t("pasteHint")}
        error={isEmpty ? t("pasteNothing") : undefined}
        onChange={(next) => {
          setText(next);
          setIsEmpty(false);
        }}
      />
      <div className="grid grid-cols-2 gap-3">
        <Button onClick={onDone}>{c("cancel")}</Button>
        <Button onClick={add}>{t("pasteAdd")}</Button>
      </div>
    </div>
  );
}

/** Pick a person, tap everything they had; the next person. */
function WhoHadWhat({ group, api }: Props) {
  const t = useT(messages);
  const format = useFormat();
  const nameOf = useNames(group);
  const radio = useId();
  const { items, change } = useItems(api);
  const { draft } = api;
  const people = peopleOf(draft, group).filter(({ id }) =>
    draft.split.members.includes(id),
  );
  const [chosen, choose] = useState<MemberId>(group.me);
  const [open, setOpen] = useState<string | null>(null);
  const person = people.find(({ id }) => id === chosen) ?? people[0];

  return (
    <div>
      <p className="text-small text-muted-foreground">{t("itemsHint")}</p>
      <fieldset className="sticky -top-4 z-1 -mx-4 border-b bg-card py-2 md:-top-6 md:-mx-6 lg:bg-background">
        <legend className="sr-only">{t("pickPerson")}</legend>
        <div className="flex overflow-x-auto px-3 [scrollbar-width:none] md:px-5">
          {people.map((member) => (
            <label
              key={member.id}
              className="flex min-w-16 flex-1 cursor-pointer flex-col items-center gap-1 rounded-control py-1.5 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-foreground"
            >
              <input
                type="radio"
                name={radio}
                checked={member === person}
                onChange={() => choose(member.id)}
                className="peer sr-only"
              />
              <span className="rounded-full outline-2 outline-offset-2 outline-transparent peer-checked:outline-foreground">
                <Avatar {...member} />
              </span>
              <span className="max-w-20 truncate text-[0.75rem] leading-4 peer-checked:font-semibold">
                {nameOf(member)}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <ul className="divide-y">
        {items.map((item, index) => {
          const has = person && person.id in item.units;
          const holders = people.filter(({ id }) => id in item.units);
          const title = item.name || t("unnamed", { number: `${index + 1}` });
          const who =
            holders.length === 0
              ? t("forEveryone")
              : holders
                  .map((member) => {
                    const count = item.units[member.id] ?? 1;
                    return count > 1
                      ? `${nameOf(member)} × ${count}`
                      : nameOf(member);
                  })
                  .join(", ");
          const tap = () => {
            if (!person) return;
            const next = tapItem(item, person.id);
            if (next) change(next);
            setOpen(next || open === item.id ? null : item.id);
          };
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={has}
                aria-expanded={
                  has && holders.length > 1 ? open === item.id : undefined
                }
                onClick={tap}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left focus-visible:-outline-offset-2"
              >
                <span
                  aria-hidden="true"
                  className={`grid size-6 flex-none place-items-center rounded-[6px] border-2 ${
                    has
                      ? "border-foreground bg-accent text-on-accent"
                      : "border-control-border"
                  }`}
                >
                  {has && <Icon name="check" size={16} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{title}</span>
                  <span className="block text-small text-muted-foreground">
                    {who}
                  </span>
                </span>
                <span className="text-row tabular-nums">
                  {format.money(
                    parsePart(item.price, draft.currency) ?? 0,
                    draft.currency,
                  )}
                </span>
              </button>
              {open === item.id && (
                <div
                  role="group"
                  aria-label={t("unitsOf", { name: title })}
                  className="mb-3 rounded-control bg-muted px-3"
                >
                  {people.map((member) => (
                    <div
                      key={member.id}
                      className="flex min-h-13 items-center gap-3"
                    >
                      <Avatar {...member} size={28} />
                      <span className="min-w-0 flex-1">{nameOf(member)}</span>
                      <Stepper
                        label={t("unitsFor", { name: nameOf(member) })}
                        value={item.units[member.id] ?? 0}
                        onChange={(count) =>
                          change(withUnits(item, member.id, count))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Summary({ group, api }: Props) {
  const t = useT(messages);
  const nameOf = useNames(group);
  const { draft, resolved } = api;
  const { members } = draft.split;
  const rest = itemsRest(draft, resolved.amount);
  return (
    <>
      <dl className="mt-3 border-t pt-3 text-body">
        <div className="flex justify-between gap-4">
          <dt className="text-muted-foreground">{t("itemsTotal")}</dt>
          <dd>
            <Money amount={itemsSum(draft)} currency={draft.currency} />
          </dd>
        </div>
        {rest !== 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">
              {t(rest > 0 ? "restMore" : "restLess")}
            </dt>
            <dd>
              <Money amount={rest} currency={draft.currency} />
            </dd>
          </div>
        )}
      </dl>
      <h3 className="mt-5 text-label text-muted-foreground">
        {t("perPerson")}
      </h3>
      <div className="divide-y">
        {peopleOf(draft, group).map((member) => {
          const isIn = members.includes(member.id);
          return (
            <label
              key={member.id}
              className="flex min-h-12 cursor-pointer items-center gap-3"
            >
              <input
                type="checkbox"
                checked={isIn}
                onChange={() => api.toggle(member.id)}
                className="check"
              />
              <Avatar {...member} size={28} />
              <span className="min-w-0 flex-1 font-medium">
                {nameOf(member)}
              </span>
              {isIn && resolved.baseAmount !== null && (
                <Money
                  amount={resolved.shares[member.id] ?? 0}
                  currency={group.currency}
                  className="text-row"
                />
              )}
            </label>
          );
        })}
      </div>
    </>
  );
}

/** An itemised bill. What nobody has taken is for everyone; tips and discounts are spread in proportion. */
export function SplitItems({ group, api }: Props) {
  const t = useT(messages);
  const isFilled = itemsSum(api.draft) > 0;
  const [view, setView] = useState<"edit" | "assign" | "paste">(
    isFilled ? "assign" : "edit",
  );

  if (view === "paste")
    return <PasteReceipt api={api} onDone={() => setView("edit")} />;
  return (
    <div>
      <div className="mb-4">
        <ChoiceGroup
          legend={t("items")}
          hideLegend
          look="segments"
          value={view}
          onChange={(next) => setView(next as "edit" | "assign")}
          options={[
            { value: "edit", label: t("items") },
            { value: "assign", label: t("assignItems") },
          ]}
        />
      </div>
      {view === "edit" ? (
        <ItemFields api={api} onPaste={() => setView("paste")} />
      ) : (
        <WhoHadWhat group={group} api={api} />
      )}
      {isFilled && <Summary group={group} api={api} />}
    </div>
  );
}
