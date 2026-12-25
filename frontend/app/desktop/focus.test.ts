import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  focusedRow,
  enterPanel,
  focusRow,
  leavePanel,
  stayHere,
  stepRow,
} from "./focus";

interface Fake {
  id: string | null;
  focus: () => void;
  setAttribute: () => void;
  closest: () => { dataset: { entry: string } } | null;
}
let active: Fake | null;
const fake = (id: string | null): Fake => {
  const element: Fake = {
    id,
    focus: vi.fn(() => {
      active = element;
    }),
    setAttribute: vi.fn(),
    closest: () => (id ? { dataset: { entry: id } } : null),
  };
  return element;
};
const rows = ["a", "b", "c"].map(fake);
const [body, heading, title] = [fake(null), fake(null), fake(null)];

beforeEach(() => {
  active = body;
  vi.stubGlobal("document", {
    body,
    get activeElement() {
      return active;
    },
    querySelectorAll: (selector: string) =>
      selector === "[data-entry] a[data-row]" ? rows : [],
    querySelector: (selector: string) =>
      ({ "[data-panel] h2": heading, "main h1": title })[selector] ?? null,
  });
});
afterEach(() => vi.unstubAllGlobals());

it("knows the row that holds the focus", () => {
  expect(focusedRow()).toBeNull();
  expect(focusRow("b")).toBe(true);
  expect(focusedRow()).toBe("b");
  expect(focusRow("gone")).toBe(false);
  expect(focusedRow()).toBe("b");
  active = null;
  expect(focusedRow()).toBeNull();
});

it("steps from the focus, else from the open row, else to the first", () => {
  expect(stepRow(1, undefined)).toBe("a");
  expect(stepRow(1, "c")).toBe("b");
  expect(stepRow(-1, "c")).toBe("a");
  expect(stepRow(-1, "c")).toBeNull();
  expect(focusedRow()).toBe("a");
  active = body;
  expect(stepRow(1, "b")).toBe("c");
  expect(stepRow(1, "b")).toBeNull();
  active = body;
  expect(stepRow(-1, "b")).toBe("a");
});

it("goes to the heading of a panel unless told to stay, once", () => {
  stayHere();
  enterPanel(true);
  expect(active).toBe(body);
  enterPanel(false);
  expect(active).toBe(body);
  enterPanel(true);
  expect(active).toBe(heading);
  expect(heading!.setAttribute).toHaveBeenCalledWith("tabindex", "-1");
});

it("goes back to the row when a panel closes, else to the title", () => {
  leavePanel("c");
  expect(focusedRow()).toBe("c");
  leavePanel("a");
  expect(focusedRow()).toBe("c");
  active = body;
  leavePanel("gone");
  expect(active).toBe(title);
  active = null;
  leavePanel(null);
  expect(active).toBe(title);
});
