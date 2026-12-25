import type { Profile } from "./client";
import { defaultColor } from "./domain/limits";
import { currencyOfLocales } from "./domain/regions";
import { ulid } from "./ulid";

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
