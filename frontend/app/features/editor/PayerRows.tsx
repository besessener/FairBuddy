"use client";

import { useId } from "react";

import { Avatar } from "../../components/Avatar";
import { Button } from "../../components/Button";
import { useFormat, useT } from "../../hooks/i18n";
import type { Group, Member } from "../../lib/client";
import { peopleOf, withPart } from "../../lib/forms/draft";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";
import { PartField } from "./PartField";
import { SplitStatus, statusId } from "./SplitStatus";
import { type DraftApi, focusField } from "./useEntryDraft";

/** One tap for one person, or an amount for each of several. */
export function PayerRows({
  group,
  api,
  onDone,
}: {
  group: Group;
  api: DraftApi;
  onDone?: () => void;
}) {
  const t = useT(messages);
  const c = useT(common);
  const format = useFormat();
  const name = useId();
  const { draft, resolved } = api;
  const { payers } = draft;
  const people = peopleOf(draft, group);
  const nameOf = (member: Member) =>
    member.id === group.me ? c("you") : member.name;

  if (payers.by === "one") {
    const pick = (member: string) => {
      api.set({ payers: { by: "one", member } });
      onDone?.();
    };
    return (
      <>
        <fieldset>
          <legend className="sr-only">
            {t(draft.kind === "refund" ? "whoGot" : "whoPaid")}
          </legend>
          <div className="divide-y">
            {people.map((member) => (
              <label
                key={member.id}
                className="flex min-h-14 cursor-pointer select-none items-center gap-3"
              >
                <Avatar {...member} />
                <span className="min-w-0 flex-1 text-body font-medium">
                  {nameOf(member)}
                </span>
                <input
                  type="radio"
                  name={name}
                  data-field={
                    member.id === payers.member ? "payers" : undefined
                  }
                  checked={member.id === payers.member}
                  onChange={() =>
                    api.set({ payers: { by: "one", member: member.id } })
                  }
                  // Choosing the one that is chosen already is a choice too. Arrow keys only move.
                  onClick={(event) => event.detail > 0 && pick(member.id)}
                  className="check"
                />
              </label>
            ))}
          </div>
        </fieldset>
        {people.length > 1 && (
          <Button
            variant="quiet"
            icon="friends"
            onClick={() => {
              api.set({
                payers: { by: "many", amounts: {}, rest: payers.member },
              });
              focusField("payers");
            }}
            className="-ml-3 mt-1"
          >
            {t("several")}
          </Button>
        )}
      </>
    );
  }

  return (
    <div data-parts>
      <ul className="divide-y">
        {people.map((member, index) => (
          <li key={member.id} className="flex min-h-14 items-center gap-3 py-1">
            <Avatar {...member} />
            <span className="min-w-0 flex-1 text-body font-medium">
              {nameOf(member)}
              {member.id === payers.rest &&
                !payers.amounts[member.id] &&
                resolved.amount !== null && (
                  <span className="block text-small text-muted-foreground">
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
              field={index === 0 ? "payers" : undefined}
              invalid={api.problem?.field === "payers"}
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
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 border-t pt-1">
        <SplitStatus group={group} api={api} of="payers" />
        <Button
          variant="quiet"
          onClick={() => {
            const [most] = Object.entries(resolved.payers).toSorted(
              ([, a], [, b]) => b - a,
            );
            api.set({ payers: { by: "one", member: most?.[0] ?? group.me } });
            // On wide screens, one person is chosen in a list outside of this.
            focusField("payers", "payer");
          }}
          className="-mr-3"
        >
          {t("single")}
        </Button>
      </div>
    </div>
  );
}
