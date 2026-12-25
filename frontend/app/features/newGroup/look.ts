/** Six in a row. */
export const EMOJI = [
  ..."🏖️ 🏔️ ✈️ 🚐 🏕️ 🏠 🛋️ 🍕 🍽️ 🍻 ☕ 🎉 🎂 🎁 💑 👨‍👩‍👧 👥 ⚽ 🎿 🎮 🎵 📚 💼 🐾".split(
    " ",
  ),
];
export const DEFAULT_EMOJI = "👥";

const PICTURE =
  /\p{Emoji_Presentation}|\p{Extended_Pictographic}|\p{RI}{2}|\u20e3/u;

/** The last emoji in a text: whoever types another one wants that. */
export function lastEmoji(text: string): string | null {
  const segments = new Intl.Segmenter().segment(text);
  return (
    [...segments]
      .map(({ segment }) => segment)
      .filter((segment) => PICTURE.test(segment))
      .at(-1) ?? null
  );
}

/** Beginnings of words in English and German. With `=` only the whole word counts, as in "bar" but not "Barcelona". */
const HINTS: readonly (readonly [emoji: string, words: string])[] = [
  ["🏖️", "beach strand"],
  ["🏔️", "hike hiking mountain wander berg alpen alps"],
  ["🎿", "ski snowboard"],
  ["🏕️", "camp zelt festival"],
  ["🚐", "roadtrip =van"],
  ["✈️", "flight flug"],
  ["🏠", "flat home house rent =wg wohnung haus miete"],
  ["🍕", "pizza"],
  ["🍽️", "dinner lunch brunch food essen restaurant kochen"],
  ["🍻", "=bar beer =pub bier kneipe stammtisch"],
  ["☕", "coffee kaffee"],
  ["🎉", "party feier silvester"],
  ["🎂", "birthday geburtstag"],
  ["🎁", "gift present geschenk"],
  ["💑", "couple wedding paar hochzeit"],
  ["👨‍👩‍👧", "family familie"],
  ["⚽", "football soccer fußball team sport verein"],
  ["🎵", "concert konzert band"],
  ["💼", "office work büro arbeit"],
  // Last, so that a skiing holiday is about skiing.
  ["🏖️", "trip holiday vacation weekend urlaub reise wochenende"],
];

/** A picture that goes with the name, such as 🎿 for "Skiing 2027". */
export function emojiFor(name: string): string {
  const words = name.toLowerCase().split(/[^\p{L}]+/u);
  const fits = (hint: string) =>
    words.some((word) =>
      hint.startsWith("=") ? word === hint.slice(1) : word.startsWith(hint),
    );
  const found = HINTS.find(([, hints]) => hints.split(" ").some(fits));
  return found ? found[0] : DEFAULT_EMOJI;
}
