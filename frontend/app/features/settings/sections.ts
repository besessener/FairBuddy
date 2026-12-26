/**
 * The parts of the settings in the order of the page. Each is a `<section id>`, and its name is the
 * message of the same key, so the desktop can link to them.
 */
export const SECTIONS = [
  "profile",
  "payment",
  "notifications",
  "look",
  "language",
  "input",
  "data",
  "account",
  "about",
] as const;

export type Section = (typeof SECTIONS)[number];
