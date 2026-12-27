"use client";

import { type ReactNode, useState } from "react";

import { TextField } from "../../components/TextField";
import { useT } from "../../hooks/i18n";
import type { Group, Member } from "../../lib/client";
import { fold } from "../../lib/fold";
import { common } from "../../lib/i18n/messages";
import { messages } from "./messages";

/** More than this, and somebody would have to look for a name. */
const FEW = 8;

/** A field that finds people by their name, as soon as there are many of them. */
export function usePeopleSearch(
  all: Member[],
  group: Group,
  /** Beside the field. */
  action?: ReactNode,
): { search: ReactNode; people: Member[] } {
  const t = useT(messages);
  const c = useT(common);
  const [text, setText] = useState("");
  if (all.length <= FEW) return { search: null, people: all };
  const wanted = fold(text.trim());
  const people = all.filter(({ id, name }) =>
    fold(id === group.me ? `${c("you")} ${name}` : name).includes(wanted),
  );
  return {
    people,
    search: (
      <div className="py-2">
        <div className="flex flex-wrap items-center gap-x-4">
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Only listens to the field in it. */}
          <div
            className="min-w-[min(100%,8rem)] flex-1"
            onKeyDown={(event) => {
              // Never saves the form around it. On the cross Enter is a click.
              if (
                event.key === "Enter" &&
                !event.metaKey &&
                !event.ctrlKey &&
                event.target instanceof HTMLInputElement
              )
                event.preventDefault();
            }}
          >
            <TextField
              label={t("searchPeople")}
              hideLabel
              name="people"
              type="search"
              autoComplete="off"
              placeholder={t("searchPeople")}
              value={text}
              onChange={setText}
            />
          </div>
          {action}
        </div>
        <p role="status" className="text-muted">
          {people.length === 0 && (
            <span className="block pt-4">{t("nobodyFound")}</span>
          )}
        </p>
      </div>
    ),
  };
}
