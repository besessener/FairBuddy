/** Widths in the bold font, in em. */
const WIDTHS: Record<string, number> = {
  ...{ "0": 0.67, "1": 0.375, "2": 0.585, "3": 0.615, "4": 0.66, "5": 0.61 },
  ...{
    "6": 0.625,
    "7": 0.53,
    "8": 0.625,
    "9": 0.62,
    ".": 0.26,
    ",": 0.26,
    "'": 0.2,
    "’": 0.24,
  },
  ...{ W: 0.95, M: 0.87 },
  ...{ " ": 0.19, "\u00A0": 0.19, "\u202F": 0.19, "-": 0.37, "€": 0.75 },
};
/** As wide as the widest of the other capitals. */
const OTHER = 0.73;
const SPACING = -0.045;

/** How far the first sign of a number moves left, so that it is in line with the text around it. */
const leadOf = (text: string) =>
  /^[17]/.test(text) ? "0em" : /^\d/.test(text) ? "-0.015em" : "-0.04em";

/**
 * The style at which a number in `text-number` just fills the nearest `@container`, up to `max` rem.
 * `extra` em stay free, for a caret.
 */
export function fitNumber(text: string, max = 6.25, extra = 0) {
  const em = [...text].reduce(
    (sum, sign) => sum + (WIDTHS[sign] ?? OTHER) + SPACING,
    extra,
  );
  return {
    fontSize: `min(${max}rem, ${(100 / em).toFixed(2)}cqi)`,
    "--lead": leadOf(text),
  };
}
