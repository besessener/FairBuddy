"use client";

import { useId } from "react";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { Icon } from "../../components/Icon";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group, Member } from "../../lib/client";
import { parsePart, peopleOf, withPart } from "../../lib/forms/draft";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { PartField } from "./PartField";
import { SplitStatus, statusId } from "./SplitStatus";
import { usePeopleSearch } from "./usePeopleSearch";
import { type DraftApi, focusField } from "./useEntryDraft";
import { useTap } from "./useTap";

/** One tap for one person, or an amount for each of several. */
export function PayerRows({
  group,
  api,
  showsStatus = true,
  onDone,
}: {
  group: Group;
  api: DraftApi;
  /** False when it stands somewhere else, for example in the slab of a sheet. */
  showsStatus?: boolean;
  onDone?: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const name = useId();
  const { keys, isTap } = useTap();
  const { draft, resolved } = api;
  const { payers } = draft;
  const all = peopleOf(draft, group);
  const { search, people } = usePeopleSearch(all, group);
  const nameOf = (member: Member) =>
    member.id === group.me ? c("you") : member.name;

  if (payers.by === "one") {
    const pick = (member: string) => {
      api.set({ payers: { by: "one", member } });
      onDone?.();
    };
    return (
      <>
        {search}
        <fieldset {...keys}>
          <legend className="sr-only">
            {t(draft.kind === "refund" ? "whoGot" : "whoPaid")}
          </legend>
          <div className="divide-y">
            {people.map((member) => (
              <label
                key={member.id}
                className="focus-box flex min-h-14 cursor-pointer select-none items-center gap-3"
              >
                <Avatar {...member} />
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                  {nameOf(member)}
                </span>
                <input
                  type="radio"
                  name={name}
                  data-field={
                    member.id === payers.member ? "payers" : undefined
                  }
                  data-focus-first={member.id === payers.member || undefined}
                  checked={member.id === payers.member}
                  onChange={() =>
                    api.set({ payers: { by: "one", member: member.id } })
                  }
                  // Choosing the one that is chosen already is a choice too. Arrow keys only move.
                  onClick={() => isTap() && pick(member.id)}
                  className="sr-only"
                />
                {member.id === payers.member && <Icon name="check" />}
              </label>
            ))}
          </div>
        </fieldset>
        {all.length > 1 && (
          <Button
            onClick={() => {
              api.set({
                payers: { by: "many", amounts: {}, rest: payers.member },
              });
              focusField("payers");
            }}
            className="mt-1"
          >
            {t("several")}
          </Button>
        )}
      </>
    );
  }

  const isBad = ({ id }: Member) => {
    const text = payers.amounts[id]?.trim();
    return Boolean(text) && parsePart(text!, draft.currency) === null;
  };
  const first = people.find(isBad) ?? people[0];
  return (
    <div data-parts>
      {search}
      <ul>
        {people.map((member) => (
          <li
            key={member.id}
            className="flex min-h-14 flex-wrap items-center justify-end gap-3 py-1"
          >
            <Avatar {...member} />
            <span className="min-w-0 flex-[1_1_3.5rem] font-medium wrap-anywhere">
              {nameOf(member)}
              {member.id === payers.rest &&
                !payers.amounts[member.id] &&
                resolved.amount !== null && (
                  <span className="block text-meta text-muted">
                    {t("paidRest")}
                  </span>
                )}
            </span>
            <PartField
              label={t("paidAmount", { name: nameOf(member) })}
              value={payers.amounts[member.id] ?? ""}
              placeholder={format.plain(
                resolved.payers[member.id] ?? 0,
                draft.currency,
              )}
              field={member === first ? "payers" : undefined}
              invalid={
                api.problem?.field === "payers" &&
                (isBad(member) || api.problem.code !== "format")
              }
              describedBy={statusId("payers")}
              onChange={(text) =>
                api.set({
                  payers: {
                    ...payers,
                    amounts: withPart(payers.amounts, member.id, text),
                  },
                })
              }
            />
          </li>
        ))}
      </ul>
      <div
        className={`flex flex-wrap items-center justify-between gap-x-4 pt-1 ${showsStatus ? "border-t-2 border-ink" : ""}`}
      >
        {showsStatus && <SplitStatus group={group} api={api} of="payers" />}
        <Button
          onClick={() => {
            const [most] = Object.entries(resolved.payers).toSorted(
              ([, a], [, b]) => b - a,
            );
            api.set({ payers: { by: "one", member: most?.[0] ?? group.me } });
            // On wide screens, one person is chosen in a list outside of this.
            focusField("payers", "payer");
          }}
        >
          {t("single")}
        </Button>
      </div>
    </div>
  );
}
