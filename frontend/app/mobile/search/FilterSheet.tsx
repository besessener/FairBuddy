"use client";

import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { Slab } from "../../components/Slab";
import { Dialog } from "../../components/Dialog";
import { SelectField } from "../../components/SelectField";
import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import type { Entry, EntryKind, Group } from "../../lib/client";
import { CATEGORIES } from "../../lib/domain/limits";
import {
  categories,
  CATEGORY_EMOJI,
  common,
  kinds,
} from "../../lib/i18n/messages";
import type { Filters } from "../../lib/ledger";
import { messages } from "./messages";
import { flip, payersIn } from "../../lib/filters";
import { type ListSort, SORTS } from "./choices";

const KINDS: EntryKind[] = ["expense", "refund", "payment"];
const SORT_WORDS = {
  "-date": "newest",
  date: "oldest",
  "-amount": "highest",
  amount: "lowest",
} as const;

function Choices<V extends string>({
  legend,
  options,
  chosen = [],
  onChange,
}: {
  legend: string;
  options: { value: V; label: string; mark?: string }[];
  chosen?: V[];
  onChange: (chosen: V[] | undefined) => void;
}) {
  return (
    <fieldset>
      <legend className="text-meta font-medium">{legend}</legend>
      <div
        className={
          options[0]!.mark
            ? "grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-x-4"
            : "flex flex-wrap gap-x-6"
        }
      >
        {options.map(({ value, label, mark }) => (
          <label
            key={value}
            className={`focus-box relative cursor-pointer select-none has-checked:font-medium ${mark ? "flex min-h-11 items-center gap-2.5" : `word ${chosen.includes(value) ? "word-main" : ""}`}`}
          >
            <input
              type="checkbox"
              checked={chosen.includes(value)}
              onChange={() => onChange(flip(chosen, value))}
              className="sr-only"
            />
            {mark ? (
              <>
                <span aria-hidden="true" className="text-[1.375rem]">
                  {mark}
                </span>
                <span className="min-w-0 flex-1">{label}</span>
                {chosen.includes(value) && <Icon name="check" />}
              </>
            ) : (
              label
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function FilterSheet({
  group,
  entries,
  filters,
  sort,
  count,
  onChange,
  onClose,
}: {
  group: Group;
  entries: Entry[];
  filters: Filters;
  sort: ListSort;
  /** How many entries match now. */
  count: number;
  onChange: (change: Filters & { sort?: ListSort }) => void;
  onClose: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const category = useT(categories);
  const kind = useT(kinds);
  const reset = () =>
    onChange({
      ...{ cat: undefined, by: undefined, kind: undefined },
      ...{ from: undefined, to: undefined, sort: "-date" },
    });
  return (
    <Dialog
      title={t("filter")}
      onClose={onClose}
      footer={
        <>
          <div className="px-(--m) pb-1">
            <Button onClick={reset}>{t("reset")}</Button>
          </div>
          <Slab onClick={onClose}>{t("show", { count })}</Slab>
        </>
      }
    >
      <div className="stack-5">
        <Choices
          legend={t("category")}
          options={CATEGORIES.map((value) => ({
            value,
            label: category(value),
            mark: CATEGORY_EMOJI[value],
          }))}
          chosen={filters.cat}
          onChange={(cat) => onChange({ cat })}
        />
        <div className="values grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-x-6 gap-y-3">
          <SelectField
            label={t("payer")}
            name="by"
            value={filters.by ?? ""}
            onChange={(by) => onChange({ by: by || undefined })}
            options={[
              { value: "", label: t("anyone") },
              ...payersIn(group, entries).map(({ id, name }) => ({
                value: id,
                label: id === group.me ? c("you") : name,
              })),
            ]}
          />
          <SelectField
            label={t("sort")}
            name="sort"
            value={sort}
            onChange={(value) => onChange({ sort: value as ListSort })}
            options={SORTS.map((value) => ({
              value,
              label: t(SORT_WORDS[value]),
            }))}
          />
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(9rem,100%),1fr))] gap-3">
          {(["from", "to"] as const).map((edge) => (
            <TextField
              key={edge}
              label={t(edge)}
              name={edge}
              type="date"
              value={filters[edge] ?? ""}
              onChange={(date) => onChange({ [edge]: date || undefined })}
            />
          ))}
        </div>
        <Choices
          legend={t("type")}
          options={KINDS.map((value) => ({ value, label: kind(value) }))}
          chosen={filters.kind}
          onChange={(chosen) => onChange({ kind: chosen })}
        />
      </div>
    </Dialog>
  );
}
