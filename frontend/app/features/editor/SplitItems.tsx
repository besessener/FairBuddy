"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";

import { Avatar, FaceRow } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { ChoiceGroup } from "../../components/ChoiceGroup";
import { IconButton } from "../../components/IconButton";
import { Money } from "../../components/Money";
import { Stepper } from "../../components/Stepper";
import { FACES } from "../../components/tiles";
import { useFormat, useT } from "../../hooks/i18n";
import type { CurrencyCode, Group, Member, MemberId } from "../../lib/client";
import { LIMITS } from "../../lib/domain/limits";
import {
  type ItemDraft,
  itemsRest,
  itemsSum,
  isUsed,
  newItem,
  parsePart,
  peopleOf,
  tapItem,
  withUnits,
} from "../../lib/forms/draft";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { PasteReceipt } from "./PasteReceipt";
import type { DraftApi } from "./useEntryDraft";

interface Props {
  group: Group;
  api: DraftApi;
}

const hasPrice = ({ price }: ItemDraft, currency: CurrencyCode) =>
  price.trim() !== "" && parsePart(price, currency) !== null;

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
  const hasNoPrice = (item: ItemDraft) =>
    isUsed(item) && !hasPrice(item, api.draft.currency);
  const unpriced = items.find(hasNoPrice);
  const isWrong = api.problem?.field === "split";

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
      <ul ref={list}>
        {items.map((item, index) => {
          const number = String(index + 1);
          return (
            <li
              key={item.id}
              className="flex items-center gap-2 border-b border-edge has-[input:focus-visible]:[box-shadow:0_1px_var(--ink)] has-[input:focus-visible]:border-ink"
            >
              <input
                data-field={index === 0 && !unpriced ? "split" : undefined}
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
                className="field min-w-0 flex-1 border-0 px-0 font-medium outline-transparent"
              />
              <input
                data-field={item === unpriced ? "split" : undefined}
                aria-label={t("itemPrice", { number })}
                aria-invalid={(isWrong && hasNoPrice(item)) || undefined}
                placeholder="0"
                value={item.price}
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="next"
                onChange={(event) =>
                  change({ ...item, price: event.target.value })
                }
                onKeyDown={onEnter}
                className="field w-24 flex-none border-0 px-0 text-right outline-transparent figures"
              />
              <IconButton
                icon="close"
                label={t("removeItem", {
                  name: item.name || t("unnamed", { number }),
                })}
                onClick={() => save(items.filter((other) => other !== item))}
                className="-mr-3"
              />
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex flex-wrap justify-between gap-x-4">
        <Button icon="plus" onClick={add}>
          {t("addItem")}
        </Button>
        <Button icon="note" onClick={onPaste}>
          {t("paste")}
        </Button>
      </div>
    </div>
  );
}

/** Pick a person, tap everything they had; the next person. */
function WhoHadWhat({ group, api, isInSheet }: Props & { isInSheet: boolean }) {
  const t = useT(messages);
  const format = useFormat();
  const nameOf = useNames(group);
  const radio = useId();
  const { items, change } = useItems(api);
  const { draft, resolved } = api;
  const people = peopleOf(draft, group).filter(({ id }) =>
    draft.split.members.includes(id),
  );
  const [chosen, choose] = useState<MemberId>(group.me);
  const [open, setOpen] = useState<string | null>(null);
  const person = people.find(({ id }) => id === chosen) ?? people[0];
  const tint = person && `bg-tint ${FACES[person.color]}`;

  return (
    <div>
      <p className="text-meta text-muted">{t("itemsHint")}</p>
      <fieldset
        className={`bleed sticky z-1 border-b pt-1 ${isInSheet ? "-top-2 bg-raised" : "top-14 bg-ground"}`}
      >
        <legend className="sr-only">{t("pickPerson")}</legend>
        <div className="flex overflow-x-auto px-(--m) [scrollbar-width:none]">
          {people.map((member) => (
            <label
              key={member.id}
              className="focus-box flex min-w-17 flex-1 cursor-pointer select-none flex-col items-center border-b-3 border-transparent px-1 pt-2 pb-1.5 has-checked:border-ink has-focus-visible:-outline-offset-3"
            >
              <input
                type="radio"
                name={radio}
                aria-label={nameOf(member)}
                aria-describedby={`${radio}-${member.id}`}
                checked={member === person}
                onChange={() => choose(member.id)}
                className="peer sr-only"
              />
              <span className="rounded outline-offset-2 peer-checked:outline-2">
                <Avatar {...member} size={44} />
              </span>
              <span className="mt-1.5 max-w-20 truncate text-meta text-muted peer-checked:font-bold peer-checked:text-ink">
                {nameOf(member)}
              </span>
              <span id={`${radio}-${member.id}`} className="text-meta">
                {resolved.baseAmount !== null && (
                  <Money
                    amount={resolved.shares[member.id] ?? 0}
                    currency={group.currency}
                  />
                )}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <ul className="divide-y">
        {items.map((item, index) => {
          if (!isUsed(item)) return null;
          const has = person && person.id in item.units;
          const holders = people.filter(({ id }) => id in item.units);
          const having = holders.length > 0 ? holders : people;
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
            <li key={item.id} className={`bleed px-(--m) ${has ? tint : ""}`}>
              <button
                type="button"
                aria-pressed={has}
                aria-expanded={
                  has && holders.length > 1 ? open === item.id : undefined
                }
                onClick={tap}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left focus-visible:-outline-offset-3"
              >
                <span
                  aria-hidden="true"
                  data-on={has || undefined}
                  className="check"
                />
                <span className="min-w-0 flex-1 wrap-anywhere">
                  <span className="block font-medium">{title}</span>
                  <span
                    className={`mt-0.5 flex items-center gap-2 text-meta ${has ? "" : "text-muted"}`}
                  >
                    {having.length <= 5 && (
                      <FaceRow members={having} size={18} />
                    )}
                    <span className="min-w-0">{who}</span>
                  </span>
                </span>
                <span className="font-medium figures">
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
                  className="pb-2 pl-9"
                >
                  {people.map((member) => (
                    <div
                      key={member.id}
                      className="flex min-h-12 items-center gap-3"
                    >
                      <Avatar {...member} size={28} />
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {nameOf(member)}
                      </span>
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

/** The sum, and who shares it. While people pick what they had, their amounts stand above. */
function Summary({ group, api, hasAmounts }: Props & { hasAmounts: boolean }) {
  const t = useT(messages);
  const nameOf = useNames(group);
  const { draft, resolved } = api;
  const { members } = draft.split;
  const rest = itemsRest(draft, resolved.amount);
  return (
    <>
      <dl className="border-t-2 border-ink pt-3">
        <div className="flex justify-between gap-4">
          <dt className="text-muted">{t("itemsTotal")}</dt>
          <dd>
            <Money amount={itemsSum(draft)} currency={draft.currency} />
          </dd>
        </div>
        {rest !== 0 && (
          <div className="flex justify-between gap-4">
            <dt className="text-muted">
              {t(rest > 0 ? "restMore" : "restLess")}
            </dt>
            <dd>
              <Money amount={rest} currency={draft.currency} />
            </dd>
          </div>
        )}
      </dl>
      <h3 className="mt-6 text-go">
        {t(hasAmounts ? "perPerson" : "takesPart")}
      </h3>
      <div className="divide-y">
        {peopleOf(draft, group).map((member) => {
          const isIn = members.includes(member.id);
          return (
            <label
              key={member.id}
              className="flex min-h-12 cursor-pointer select-none items-center gap-3"
            >
              <input
                type="checkbox"
                checked={isIn}
                onChange={() => api.toggle(member.id)}
                className="check"
              />
              <Avatar {...member} size={28} />
              <span
                className={`min-w-0 flex-1 font-medium wrap-anywhere ${isIn ? "" : "text-muted"}`}
              >
                {nameOf(member)}
              </span>
              {hasAmounts && isIn && resolved.baseAmount !== null && (
                <Money
                  amount={resolved.shares[member.id] ?? 0}
                  currency={group.currency}
                  className="font-medium"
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
export function SplitItems({
  group,
  api,
  isInSheet,
}: Props & { isInSheet: boolean }) {
  const t = useT(messages);
  const { split } = api.draft;
  const isFilled = itemsSum(api.draft) > 0;
  const { problem } = api;
  const isWrong = problem?.field === "split";
  const [view, setView] = useState<"edit" | "assign">(
    isFilled && !isWrong ? "assign" : "edit",
  );
  // What is wrong with an item is put right where it is typed.
  const [seen, setSeen] = useState(problem);
  if (problem !== seen) {
    setSeen(problem);
    if (isWrong) setView("edit");
  }

  if (split.receipt !== undefined)
    return (
      <div className="pt-4">
        <PasteReceipt api={api} hasActions={!isInSheet} />
      </div>
    );
  return (
    <div>
      <div className="my-1">
        <ChoiceGroup
          legend={t("items")}
          hideLegend
          look="words"
          value={view}
          onChange={(next) => setView(next as "edit" | "assign")}
          options={[
            { value: "edit", label: t("itemByItem") },
            { value: "assign", label: t("assignItems") },
          ]}
        />
      </div>
      {view === "edit" ? (
        <ItemFields
          api={api}
          onPaste={() => api.set({ split: { ...split, receipt: "" } })}
        />
      ) : (
        <WhoHadWhat group={group} api={api} isInSheet={isInSheet} />
      )}
      {isFilled && (
        <Summary group={group} api={api} hasAmounts={view === "edit"} />
      )}
    </div>
  );
}
