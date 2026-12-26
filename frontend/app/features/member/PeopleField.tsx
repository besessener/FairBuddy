"use client";

import { type ReactNode, useRef, useState } from "react";

import { Avatar } from "../../components/Avatar";
import { Icon } from "../../components/Icon";
import { IconButton } from "../../components/IconButton";
import { TextField } from "../../components/TextField";
import { useAppState } from "../../hooks/data";
import { useT } from "../../hooks/i18n";
import { announce } from "../../lib/announce";
import type { Group } from "../../lib/client";
import { defaultColor, LIMITS } from "../../lib/domain/limits";
import { haptic } from "../../lib/haptics";
import { messages } from "./messages";
import {
  type Choice,
  choiceFrom,
  choiceOf,
  repeatedName,
  roomFor,
  splitNames,
  suggestions,
  textError,
} from "./people";

const NOBODY: string[] = [];

/** The names of people. `take` adds what is still in the field and returns everybody, or null when something is wrong. */
export function usePeople({
  group,
  present,
  onDone,
}: {
  group: Group | null;
  /** Names that are taken already. */
  present: string[];
  /** Enter in the empty field. */
  onDone: () => void;
}): {
  choices: Choice[];
  /** Neither a choice nor a letter in the field. */
  isEmpty: boolean;
  take: () => Choice[] | null;
  focus: () => void;
  field: ReactNode;
} {
  const t = useT(messages);
  const groups = useAppState((state) => state.groups);
  const hidden = useAppState((state) => state.profile?.hidden ?? NOBODY);
  const [choices, setChoices] = useState<Choice[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  // Takes the focus when a name is gone. The input would open the keyboard of a phone.
  const frame = useRef<HTMLDivElement>(null);

  const refuse = (reason: string) => {
    setError(reason);
    haptic("rejected");
    input.current?.focus();
    return null;
  };
  /** Adds names. Those that do not work stay in the field. */
  const addNames = (names: string[], rest: string): Choice[] | null => {
    const bad = names.find((name) => textError("name", name));
    if (bad) {
      setText(bad);
      return refuse(
        t(textError("name", bad) === "length" ? "tooLong" : "badName"),
      );
    }
    const next = [...choices, ...names.map(choiceOf)];
    if (next.length > roomFor(group, LIMITS.activeMembers))
      return refuse(t("full"));
    setChoices(next);
    setText(rest);
    setError(undefined);
    if (names.length > 0) announce(t("added", { name: names.join(", ") }));
    return next;
  };
  const take = () => {
    const { done, rest } = splitNames(`${text},`);
    return addNames(done, rest);
  };

  const twice = repeatedName(choices, present);
  const offered = suggestions({
    groups: Object.values(groups),
    hidden,
    group,
    choices,
    typed: text,
  });

  const field = (
    <div ref={frame} tabIndex={-1} className="stack-4">
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (text.trim() === "") return onDone();
          take();
          input.current?.focus();
        }}
      >
        <div className="flex items-start">
          <div className="min-w-0 flex-1">
            <TextField
              ref={input}
              label={t("names")}
              name="people"
              value={text}
              placeholder={t("placeholder")}
              autoComplete="off"
              hint={t("hint")}
              error={error}
              onChange={(value) => {
                const { done, rest } = splitNames(value);
                if (done.length > 0) addNames(done, rest);
                else {
                  setText(value);
                  setError(undefined);
                }
              }}
            />
          </div>{" "}
          {/* Beside the field, below its label. */}
          <IconButton
            type="submit"
            icon="plus"
            label={t("add")}
            className="mt-6 -mr-[min(0.75rem,var(--m))] ml-1"
          />
        </div>
      </form>

      {choices.length > 0 && (
        <ul aria-label={t("chosen")} className="flex flex-wrap gap-x-5">
          {choices.map((choice) => (
            <li key={choice.id}>
              <button
                type="button"
                title={t("removeName", { name: choice.name })}
                className="word word-icon gap-2"
                onClick={() => {
                  setChoices(choices.filter((other) => other !== choice));
                  announce(t("removed", { name: choice.name }));
                  frame.current?.focus({ preventScroll: true });
                }}
              >
                <Avatar
                  name={choice.name}
                  emoji={choice.emoji}
                  color={choice.color ?? defaultColor(choice.id)}
                  imageId={choice.imageId}
                  size={28}
                />
                <span className="sr-only">
                  {t("removeName", { name: choice.name })}
                </span>
                <span aria-hidden="true" className="max-w-40 truncate">
                  {choice.name}
                </span>
                <Icon name="close" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {twice && (
        <p className="flex gap-2 text-meta text-muted">
          <Icon name="friends" />
          <span className="min-w-0">{t("twice", { name: twice })}</span>
        </p>
      )}

      {offered.length > 0 && (
        <div role="group" aria-label={t("known")}>
          <p className="text-meta font-medium">{t("known")}</p>
          <div className="run-off gap-x-5">
            {offered.map((person) => (
              <button
                key={person.key}
                type="button"
                className="word word-icon gap-2 font-normal focus-visible:-outline-offset-3"
                onClick={() => {
                  if (choices.length >= roomFor(group, LIMITS.activeMembers))
                    return void refuse(t("full"));
                  setChoices([...choices, choiceFrom(person)]);
                  setText("");
                  announce(t("added", { name: person.name }));
                  frame.current?.focus({ preventScroll: true });
                }}
              >
                <Avatar
                  name={person.name}
                  emoji={person.emoji}
                  color={person.color}
                  imageId={person.imageId}
                  size={28}
                />
                <span className="sr-only">
                  {t("addName", { name: person.name })}
                </span>
                <span aria-hidden="true" className="max-w-40 truncate">
                  {person.name}
                </span>
                <Icon name="plus" size={16} />
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
  return {
    choices,
    isEmpty: choices.length === 0 && text.trim() === "",
    take,
    focus: () => input.current?.focus(),
    field,
  };
}
