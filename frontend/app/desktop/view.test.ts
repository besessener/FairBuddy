import { describe, expect, it } from "vitest";

import {
  directionOf,
  nextSort,
  periodOf,
  periods,
  sortOf,
  sortParam,
} from "./view";

describe("order", () => {
  it.each([
    ["title", "title"],
    ["-amount", "-amount"],
    ["payer", "payer"],
    ["date", "date"],
    ["--date", "-date"],
    ["colour", "-date"],
    [undefined, "-date"],
  ])("reads %s from the address", (text, sort) =>
    expect(sortOf(text)).toBe(sort),
  );

  it.each([
    ["title", "date", "-date"],
    ["title", "amount", "-amount"],
    ["-date", "title", "title"],
    ["-date", "payer", "payer"],
    ["-date", "date", "date"],
    ["date", "date", "-date"],
    ["title", "title", "-title"],
    ["-title", "title", "title"],
  ] as const)("from %s, a click on %s gives %s", (sort, column, next) =>
    expect(nextSort(sort, column)).toBe(next),
  );

  it("names the direction for the sorted column only", () => {
    expect(directionOf("title", "title")).toBe("ascending");
    expect(directionOf("-title", "title")).toBe("descending");
    expect(directionOf("title", "date")).toBeUndefined();
  });

  it("keeps the usual order out of the address", () => {
    expect(sortParam("-date")).toBeUndefined();
    expect(sortParam("date")).toBe("date");
  });
});

describe("periods", () => {
  it("covers whole months and years", () => {
    expect(periods("2026-03-31")).toEqual({
      thisMonth: { from: "2026-03-01", to: "2026-03-31" },
      lastMonth: { from: "2026-02-01", to: "2026-02-28" },
      thisYear: { from: "2026-01-01", to: "2026-12-31" },
    });
    expect(periods("2026-01-15").lastMonth).toEqual({
      from: "2025-12-01",
      to: "2025-12-31",
    });
    expect(periods("2028-02-10").thisMonth.to).toBe("2028-02-29");
  });

  it("finds the name of the dates", () => {
    const today = "2026-03-15";
    expect(periodOf({}, today)).toBe("any");
    expect(periodOf(periods(today).lastMonth, today)).toBe("lastMonth");
    expect(periodOf(periods(today).thisYear, today)).toBe("thisYear");
    expect(periodOf({ from: "2026-03-01" }, today)).toBe("custom");
    expect(periodOf({ to: "2026-03-31" }, today)).toBe("custom");
    expect(periodOf({ from: "2026-03-01", to: "2026-03-30" }, today)).toBe(
      "custom",
    );
    expect(periodOf({ from: "2026-03-02", to: "2026-03-31" }, today)).toBe(
      "custom",
    );
  });
});
