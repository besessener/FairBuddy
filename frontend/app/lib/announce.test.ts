import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  announce,
  getAnnouncement,
  sayAnnouncement,
  subscribeAnnouncement,
} from "./announce";

const SILENT = { polite: "", urgent: "" };

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.runAllTimers();
  vi.useRealTimers();
});

it("says a text politely or urgently", () => {
  announce("Saved.");
  expect(getAnnouncement()).toEqual({ polite: "Saved.", urgent: "" });
  announce("Failed.", true);
  expect(getAnnouncement()).toEqual({ polite: "", urgent: "Failed." });
});

it("changes the text when the same is said again", () => {
  const said = ["Saved.", "Saved.", "Saved."].map((text) => {
    announce(text);
    return getAnnouncement().polite;
  });
  expect(said).toEqual(["Saved.", "Saved.\u00a0", "Saved."]);
});

it("forgets three seconds after the last text", () => {
  announce("One");
  vi.advanceTimersByTime(2000);
  announce("Two");
  vi.advanceTimersByTime(2999);
  expect(getAnnouncement().polite).toBe("Two");
  vi.advanceTimersByTime(1);
  expect(getAnnouncement()).toEqual(SILENT);
});

it("lets only one live region say it", () => {
  announce("1 result");
  expect(sayAnnouncement().polite).toBe("1 result");
  // A dialog has closed, and the page has a new region.
  expect(sayAnnouncement()).toEqual(SILENT);
  announce("1 result");
  expect(sayAnnouncement().polite).toBe("1 result\u00a0");
});

it("tells its listeners until they leave", () => {
  const listener = vi.fn();
  const stop = subscribeAnnouncement(listener);
  announce("Saved.");
  vi.runAllTimers();
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  announce("Saved.");
  expect(listener).toHaveBeenCalledTimes(2);
});
