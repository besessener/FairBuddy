import { beforeEach, describe, expect, it } from "vitest";

import { FakeStorage } from "./fixtures.mjs";
import { forget, Journal } from "./journal";

let storage: FakeStorage;
let owner: string | null;
const open = () => new Journal(storage, () => owner && `app:${owner}:`);
const all = () => Object.fromEntries(storage.items);

beforeEach(() => {
  storage = new FakeStorage();
  owner = "ada";
});

describe("the journal", () => {
  it("holds exactly what it was told last", () => {
    const journal = open();
    const a = { title: "A" };
    expect(
      journal.keep(
        new Map([
          ["1", a],
          ["2", { title: "B" }],
        ]),
      ),
    ).toBe(true);
    expect(all()).toEqual({
      "app:ada:1": '{"title":"A"}',
      "app:ada:2": '{"title":"B"}',
    });
    journal.keep(
      new Map([
        ["1", { title: "A2" }],
        ["3", a],
      ]),
    );
    expect(all()).toEqual({
      "app:ada:1": '{"title":"A2"}',
      "app:ada:3": '{"title":"A"}',
    });
    expect(journal.keep(new Map())).toBe(true);
    expect(all()).toEqual({});
  });

  it("writes only what is new", () => {
    const journal = open();
    const a = { title: "A" };
    journal.keep(new Map([["1", a]]));
    storage.items.clear();
    journal.keep(new Map([["1", a]]));
    expect(all()).toEqual({});
  });

  it("gives the next page what is left, oldest first, and nothing of its own", () => {
    storage.items.set("app:ada:3", "[3]");
    storage.items.set("app:ada:1", "[1]");
    storage.items.set("app:ada:2", "{half");
    storage.items.set("app:ben:1", "[1]");
    storage.items.set("other", "[1]");
    const journal = open();
    journal.keep(new Map([["4", [4]]]));
    expect(journal.read()).toEqual([
      ["1", [1]],
      ["2", null],
      ["3", [3]],
    ]);
  });

  it("removes what was taken over, but not what it still needs itself", () => {
    storage.items.set("app:ada:1", "[1]");
    storage.items.set("app:ada:2", "[2]");
    const journal = open();
    journal.keep(new Map([["1", [1]]]));
    journal.remove("1");
    journal.remove("2");
    expect(Object.keys(all())).toEqual(["app:ada:1"]);
  });

  it("says when the browser does not take something, and tries again", () => {
    const journal = open();
    storage.isBlocked = true;
    const records = new Map([["1", [1]]]);
    expect(journal.keep(records)).toBe(false);
    expect(journal.read()).toEqual([]);
    expect(() => journal.remove("1")).not.toThrow();
    storage.isBlocked = false;
    expect(journal.keep(records)).toBe(true);
    expect(all()).toEqual({ "app:ada:1": "[1]" });
    storage.isBlocked = true;
    expect(journal.keep(new Map())).toBe(true);
  });

  it("neither keeps nor reads anything while nobody knows whose it is", () => {
    owner = null;
    storage.items.set("null1", "[1]");
    const journal = open();
    expect(journal.keep(new Map())).toBe(true);
    expect(journal.keep(new Map([["1", [1]]]))).toBe(false);
    expect(journal.read()).toEqual([]);
    expect(all()).toEqual({ null1: "[1]" });
  });

  it("takes nothing new once it is closed, but still cleans up", () => {
    const journal = open();
    journal.keep(new Map([["1", [1]]]));
    journal.close();
    expect(journal.keep(new Map([["2", [2]]]))).toBe(false);
    expect(all()).toEqual({});
  });
});

it("forgets everything of one kind", () => {
  storage.items.set("app:ada:1", "1");
  storage.items.set("app:ben:2", "2");
  storage.items.set("application", "3");
  forget(storage, "app:");
  expect(all()).toEqual({ application: "3" });
  storage.isBlocked = true;
  expect(() => forget(storage, "app")).not.toThrow();
});
