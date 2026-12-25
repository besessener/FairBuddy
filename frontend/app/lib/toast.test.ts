import { afterEach, beforeEach, expect, it, vi } from "vitest";

import {
  closeToast,
  getToast,
  passToast,
  showToast,
  startToastClock,
  stopToastClock,
  subscribeToast,
  undoToast,
} from "./toast";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  closeToast();
  vi.useRealTimers();
});

it("shows one toast for eight seconds", () => {
  showToast({ text: "Saved." });
  expect(getToast()).toMatchObject({ text: "Saved.", tone: "info" });
  vi.advanceTimersByTime(7999);
  expect(getToast()).not.toBeNull();
  vi.advanceTimersByTime(1);
  expect(getToast()).toBeNull();
});

it("gives a new toast its own id and full time", () => {
  showToast({ text: "One" });
  const first = getToast()!.id;
  vi.advanceTimersByTime(5000);
  showToast({ text: "Two" });
  expect(getToast()!.id).not.toBe(first);
  vi.advanceTimersByTime(5000);
  expect(getToast()?.text).toBe("Two");
});

it("stops the clock and starts it again from the beginning", () => {
  showToast({ text: "Saved." });
  vi.advanceTimersByTime(7000);
  stopToastClock();
  vi.advanceTimersByTime(60_000);
  expect(getToast()).not.toBeNull();
  startToastClock();
  startToastClock();
  vi.advanceTimersByTime(7999);
  expect(getToast()).not.toBeNull();
  vi.advanceTimersByTime(1);
  expect(getToast()).toBeNull();
});

it("keeps an error until it is closed", () => {
  showToast({ text: "No.", tone: "error" });
  startToastClock();
  vi.advanceTimersByTime(60_000);
  expect(getToast()).toMatchObject({ text: "No.", tone: "error" });
  closeToast();
  expect(getToast()).toBeNull();
});

it("undoes once, after closing", () => {
  const undo = vi.fn(() => expect(getToast()).toBeNull());
  showToast({ text: "Deleted", undo });
  expect(undoToast()).toBe(true);
  expect(undo).toHaveBeenCalledTimes(1);
  expect(undoToast()).toBe(false);
  expect(undo).toHaveBeenCalledTimes(1);
});

it("keeps a toast that has nothing to undo", () => {
  showToast({ text: "Copied" });
  expect(undoToast()).toBe(false);
  expect(getToast()?.text).toBe("Copied");
});

it("leaves on the next screen only what somebody can still act on", () => {
  showToast({ text: "You are in" });
  passToast();
  expect(getToast()).toBeNull();
  passToast();
  showToast({ text: "Deleted", undo: () => {} });
  passToast();
  expect(getToast()?.text).toBe("Deleted");
  showToast({ text: "No.", tone: "error" });
  passToast();
  expect(getToast()?.text).toBe("No.");
});

it("starts no clock without a toast", () => {
  startToastClock();
  expect(vi.getTimerCount()).toBe(0);
});

it("tells its listeners until they leave", () => {
  const listener = vi.fn();
  const stop = subscribeToast(listener);
  showToast({ text: "Saved." });
  closeToast();
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  showToast({ text: "Saved." });
  expect(listener).toHaveBeenCalledTimes(2);
});
