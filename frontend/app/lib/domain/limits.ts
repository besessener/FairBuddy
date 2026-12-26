import type { Category, Color, Ulid } from "../client";

/** The order counts: `defaultColor` picks by position. */
export const COLORS = [
  "marigold",
  "coral",
  "rose",
  "lilac",
  "sky",
  "mint",
  "lime",
  "sand",
] as const satisfies readonly Color[];

export const CATEGORIES = [
  "food",
  "groceries",
  "transport",
  "lodging",
  "activities",
  "shopping",
  "home",
  "health",
  "gifts",
  "other",
] as const satisfies readonly Category[];

export const LIMITS = {
  groupName: 60,
  name: 40,
  title: 80,
  itemName: 80,
  note: 500,
  amount: 100_000_000_000,
  items: 60,
  units: 99,
  share: 99,
  payers: 50,
  activeMembers: 50,
  /** Everybody in a group, also those who have left. */
  spots: 100,
  entries: 5000,
  rules: 50,
  groups: 100,
  /** People that somebody does not want to see, and the length of the text that names one. */
  hidden: 500,
  hiddenKey: 80,
  importBatch: 50,
  imageBytes: 1_048_576,
  /** Pixels of the longer side. */
  receiptSide: 1600,
  groupSide: 512,
  faceBytes: 65_536,
  faceSide: 256,
  faces: 100,
  /** How far from today a date may be, and how far back a rule may begin. */
  daysAhead: 366,
  daysBack: 366,
} as const;

/** Colour of a new group or open spot: the sum of the character codes of its id modulo 8. */
export function defaultColor(id: Ulid): Color {
  const sum = Array.from(id).reduce(
    (total, char) => total + char.charCodeAt(0),
    0,
  );
  return COLORS[(sum % 8) as 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7];
}
