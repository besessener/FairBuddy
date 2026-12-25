import type {
  Color,
  CurrencyCode,
  Group,
  GroupId,
  Member,
  MemberId,
  Minor,
  Profile,
} from "./client";
import { currencyOfLocales } from "./domain/currencies";
import { byAscii } from "./domain/ids";
import { defaultColor } from "./domain/limits";
import { transfers } from "./domain/transfers";
import { ulid } from "./ulid";

export interface Person {
  /** Person id, or "name:" and the lower-case name for spots without an account. */
  key: string;
  name: string;
  emoji: string | null;
  color: Color;
  account: boolean;
  spots: { groupId: GroupId; memberId: MemberId }[];
  /**
   * Net of the suggested payments between us, per currency, zeros left out.
   * Above 0: this person pays me; below 0: I pay them.
   */
  balances: Record<CurrencyCode, Minor>;
}

export function personKey(member: Pick<Member, "personId" | "name">): string {
  return member.personId ?? `name:${member.name.toLowerCase()}`;
}

/** Everybody I share a group with, by name. People who left are not listed. */
export function people(groups: Group[], hidden: string[]): Person[] {
  const found = new Map<string, Person>();
  for (const group of groups) {
    const payments = transfers(
      Object.fromEntries(group.members.map(({ id, balance }) => [id, balance])),
    );
    for (const member of group.members) {
      const key = personKey(member);
      if (member.id === group.me || member.archived || hidden.includes(key))
        continue;
      const { name, emoji, color, account } = member;
      const person = found.get(key) ?? {
        key,
        name,
        emoji,
        color,
        account,
        spots: [],
        balances: {},
      };
      person.spots.push({ groupId: group.id, memberId: member.id });
      for (const { from, to, amount } of payments) {
        const net =
          from === member.id && to === group.me
            ? amount
            : from === group.me && to === member.id
              ? -amount
              : 0;
        person.balances[group.currency] =
          (person.balances[group.currency] ?? 0) + net;
      }
      found.set(key, person);
    }
  }
  return [...found.values()]
    .map((person) => ({
      ...person,
      balances: Object.fromEntries(
        Object.entries(person.balances).filter(([, amount]) => amount !== 0),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || byAscii(a.key, b.key));
}

/** Many, so that the people of a group rarely get the same one. */
const ANIMALS =
  "🦊 🐻 🐼 🦉 🐸 🐙 🐱 🐶 🦁 🐝 🦄 🐢 🐨 🐯 🐰 🐹 🐧 🐤 🦆 🦅 🐺 🐴 🦋 🐞 🦀 🐠 🐬 🐳 🦈 🐘 🦒 🦓 🦔 🦦 🦥 🦩 🦜 🦚 🦌 🦘 🦙 🐊 🦎 🐡 🦑 🐲 🦖 🦝".split(
    " ",
  );

/** The profile somebody starts with when only the name is known. */
export function newProfile(name: string, locales: readonly string[]): Profile {
  return {
    name,
    emoji:
      ANIMALS[crypto.getRandomValues(new Uint32Array(1))[0]! % ANIMALS.length]!,
    color: defaultColor(ulid()),
    currency: currencyOfLocales(locales),
    hidden: [],
  };
}
