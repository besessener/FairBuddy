import type { Color, Group, ImageId, NewMember } from "../../lib/client";
import { foldName } from "../../lib/domain/text";
import { checkText } from "../../lib/domain/text";
import { people, personKey } from "../../lib/people";
import { ulid } from "../../lib/ulid";

/** Somebody who will be in the group. */
export interface Choice extends NewMember {
  /** Of the suggestion it came from. */
  key: string | null;
  emoji: string | null;
  color: Color | null;
  imageId: ImageId | null;
}
export interface Suggestion extends Omit<Choice, "id" | "key" | "color"> {
  key: string;
  color: Color;
}

const SHOWN = 8;
const SEPARATORS = /[,;\n]/;

/** "Mia, Tom, A": Mia and Tom are finished, A is still being typed. */
export function splitNames(text: string): { done: string[]; rest: string } {
  const parts = text.split(SEPARATORS);
  const rest = parts.pop()!.trimStart();
  return { done: parts.map((name) => name.trim()).filter(Boolean), rest };
}

/** Why a name cannot be used. */
export function textError(
  field: "name" | "groupName",
  text: string,
): "required" | "length" | "characters" | null {
  const checked = checkText(field, text);
  return "error" in checked
    ? (checked.error as "required" | "length" | "characters")
    : null;
}

export function choiceOf(name: string): Choice {
  return {
    id: ulid(),
    name,
    key: null,
    emoji: null,
    color: null,
    imageId: null,
  };
}

export function choiceFrom(person: Suggestion) {
  return { ...choiceOf(person.name), ...person } satisfies Choice;
}

/** What the API takes. */
export function toMembers(choices: readonly Choice[]): NewMember[] {
  return choices.map(({ id, name, known }) => ({
    id,
    name,
    ...(known && { known }),
  }));
}

/** The first name that is there twice. Allowed, but hard to tell apart. */
export function repeatedName(
  choices: readonly Pick<Choice, "name">[],
  present: readonly string[],
): string | null {
  const seen = new Set(present.map(foldName));
  for (const { name } of choices) {
    if (seen.has(foldName(name))) return name;
    seen.add(foldName(name));
  }
  return null;
}

/**
 * People from my groups who are not in this one yet, those I share most groups with first. An account comes along,
 * so nobody has to be invited twice.
 */
export function suggestions(options: {
  groups: readonly Group[];
  hidden: string[];
  /** The group they are for, once it exists. */
  group: Group | null;
  choices: readonly Choice[];
  typed: string;
}): Suggestion[] {
  const { groups, hidden, group, choices, typed } = options;
  const present = new Set([
    ...choices.map(({ key }) => key),
    ...(group?.members ?? [])
      .filter((member) => !member.archived)
      .map(personKey),
  ]);
  return people([...groups], hidden)
    .filter(
      ({ key, name }) =>
        !present.has(key) && foldName(name).includes(foldName(typed)),
    )
    .sort((a, b) => b.spots.length - a.spots.length)
    .slice(0, SHOWN)
    .map(({ key, name, emoji, color, imageId, account, spots }) => ({
      key,
      name,
      emoji,
      color,
      imageId,
      ...(account && { known: spots[0]! }),
    }));
}

/** How many more fit in. */
export function roomFor(group: Pick<Group, "members"> | null, most: number) {
  const active = group
    ? group.members.filter((member) => !member.archived).length
    : 1;
  return most - active;
}
