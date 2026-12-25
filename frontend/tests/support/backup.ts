import type { Backup } from "../../app/lib/export/backup";
import { ulid } from "../../app/lib/ulid";

const TITLES = ["Pizza", "Taxi", "Museum", "Groceries", "Coffee", "Hotel"];
const DAY = 86_400_000;

/** A backup with one large group, as after some years in a shared flat. */
export function largeBackup(count: number): Backup {
  const [ada, ben, mia, tom] = [ulid(), ulid(), ulid(), ulid()];
  const members = [ada, ben, mia, tom];
  const from = Date.parse("2024-01-01");
  return {
    format: "fairbuddy",
    version: 1,
    exportedAt: "2026-06-15T12:00:00Z",
    groups: [
      {
        group: {
          id: ulid(),
          name: "Large flat",
          emoji: "🏠",
          color: "sky",
          currency: "EUR",
          me: { id: ada, name: "Ada" },
          members: [
            { id: ben, name: "Ben" },
            { id: mia, name: "Mia" },
            { id: tom, name: "Tom" },
          ],
        },
        defaultSplit: { mode: "equal" },
        archived: [],
        rules: [],
        entries: Array.from({ length: count }, (_, index) => {
          const amount = 500 + ((index * 377) % 9000);
          return {
            id: ulid(),
            kind: "expense",
            title: `${TITLES[index % TITLES.length]} ${index}`,
            category: "food",
            note: "",
            date: new Date(from + (index % 800) * DAY)
              .toISOString()
              .slice(0, 10),
            amount,
            currency: "EUR",
            rate: null,
            baseAmount: amount,
            payers: { [members[index % members.length]!]: amount },
            split: { mode: "equal", members },
            method: null,
          };
        }),
      },
    ],
  };
}
