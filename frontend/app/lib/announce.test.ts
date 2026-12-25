import { afterEach, expect, it, vi } from "vitest";

import {
  announce,
  clearAnnouncement,
  getAnnouncement,
  subscribeAnnouncement,
} from "./announce";

afterEach(clearAnnouncement);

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

it("tells its listeners only about changes", () => {
  const listener = vi.fn();
  const stop = subscribeAnnouncement(listener);
  clearAnnouncement();
  expect(listener).not.toHaveBeenCalled();
  announce("Saved.");
  clearAnnouncement();
  expect(getAnnouncement()).toEqual({ polite: "", urgent: "" });
  expect(listener).toHaveBeenCalledTimes(2);
  stop();
  announce("Saved.");
  expect(listener).toHaveBeenCalledTimes(2);
});
