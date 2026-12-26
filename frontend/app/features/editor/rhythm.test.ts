import { expect, it } from "vitest";

import type { Entry } from "../../lib/client";
import { nextOf } from "./rhythm";

const TODAY = "2026-12-25";
const monthly = { every: "month", end: null } as const;
const next = (
  date: string,
  isStored: boolean,
  end: string | null = null,
): string | null =>
  nextOf(
    {
      date,
      repeat: { ...monthly, end },
      stored: isStored ? ({} as Entry) : null,
    },
    TODAY,
  );

it("does not promise the past for an expense that is there already", () => {
  expect(next("2026-07-20", true)).toBe("2027-01-20");
  expect(next("2026-07-25", true)).toBe(TODAY);
  expect(next("2026-12-25", true)).toBe("2027-01-25");
  expect(next("2027-02-10", true)).toBe("2027-03-10");
});

it("says when a new one comes back", () => {
  expect(next("2026-07-20", false)).toBe("2026-08-20");
  expect(next("2026-12-25", false)).toBe("2027-01-25");
});

it("knows when there is no next time", () => {
  expect(next("2026-12-25", false, "2027-01-24")).toBeNull();
  expect(next("2026-07-20", true, "2026-12-31")).toBeNull();
  expect(nextOf({ date: TODAY, repeat: null, stored: null }, TODAY)).toBeNull();
});
