import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  activityUrl,
  friendUrl,
  type GroupUrl,
  groupsUrl,
  groupUrl,
  inviteUrl,
  joinUrl,
  landingUrl,
  loginUrl,
  parseGroupUrl,
  parseInvite,
  privacyUrl,
  routeOf,
  safeNext,
  withoutOverlay,
  settingsUrl,
} from "./urls";

const G = "01JGDEM0GR0VP0000000000000";
const E = "01JGDEM0E00000000000000001";
const M = "01JGDEM0M00000000000000001";

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "/FairBuddy"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const parse = (query: string) => parseGroupUrl(new URLSearchParams(query));
const queryOf = (url: string) => url.slice(url.indexOf("?") + 1);

describe("groupUrl", () => {
  it("writes only what is set", () => {
    expect(groupUrl({ g: G })).toBe(`/FairBuddy/group/?g=${G}`);
    expect(
      groupUrl({ g: G, view: "expenses", q: "", cat: [], edit: false }),
    ).toBe(`/FairBuddy/group/?g=${G}`);
    expect(groupUrl({ g: G, e: E, edit: true })).toBe(
      `/FairBuddy/group/?g=${G}&e=${E}&edit=1`,
    );
  });

  it("keeps lists readable and text safe", () => {
    expect(groupUrl({ g: G, cat: ["food", "home"], q: "a&b ü" })).toBe(
      `/FairBuddy/group/?g=${G}&cat=food,home&q=a%26b+%C3%BC`,
    );
  });

  it("is read back as it was written", () => {
    const url: GroupUrl = {
      g: G,
      view: "balances",
      e: E,
      edit: true,
      new: true,
      copy: E,
      settle: true,
      payee: M,
      payer: M,
      q: "pizza, pasta",
      cat: ["food", "gifts"],
      by: M,
      from: "2026-01-01",
      to: "2026-12-31",
      kind: ["expense", "payment"],
      sort: "-amount",
    };
    expect(parse(queryOf(groupUrl(url)))).toEqual(url);
  });
});

describe("parseGroupUrl", () => {
  it("needs a valid group", () => {
    expect(parse("")).toBeNull();
    expect(parse("g=abc")).toBeNull();
    expect(parse(`g=${G}`)).toEqual({ g: G });
  });

  it("leaves out what is not valid", () => {
    const query =
      `g=${G}&view=x&e=1&edit=true&new=0&copy=x&settle=yes&payee=x&payer=x` +
      "&cat=food,cars&by=x&from=2026-13-01&to=1.1.2026&kind=gift&sort=";
    expect(parse(query)).toEqual({ g: G, cat: ["food"] });
    expect(parse(`g=${G}&from=x2026-01-01&to=2026-01-01x`)).toEqual({ g: G });
  });
});

it("builds the other addresses", () => {
  expect(groupsUrl()).toBe("/FairBuddy/groups/");
  expect(groupsUrl({ create: true })).toBe("/FairBuddy/groups/?create=1");
  expect(groupsUrl({ newEntry: true })).toBe("/FairBuddy/groups/?new=1");
  expect(groupsUrl({ demo: true })).toBe("/FairBuddy/groups/?demo=1");
  expect(friendUrl()).toBe("/FairBuddy/friends/");
  expect(friendUrl("name:mia b")).toBe("/FairBuddy/friends/?f=name%3Amia+b");
  expect(activityUrl()).toBe("/FairBuddy/activity/");
  expect(settingsUrl()).toBe("/FairBuddy/settings/");
  expect(privacyUrl()).toBe("/FairBuddy/privacy/");
  expect(landingUrl()).toBe("/FairBuddy/");
  expect(loginUrl()).toBe("/FairBuddy/login/?mode=signin");
  expect(joinUrl()).toBe("/FairBuddy/join/");
  expect(loginUrl("signup", joinUrl())).toBe(
    "/FairBuddy/login/?mode=signup&next=%2FFairBuddy%2Fjoin%2F",
  );
});

it("gives the router an address without the base path", () => {
  expect(routeOf(groupsUrl({ create: true }))).toBe("/groups/?create=1");
  vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "");
  expect(routeOf(groupsUrl())).toBe("/groups/");
});

describe("safeNext", () => {
  it("keeps addresses of the app", () => {
    const url = `/FairBuddy/group/?g=${G}&new=1#x`;
    expect(safeNext(url)).toBe(url);
  });

  it.each([
    null,
    "",
    "https://evil.example/FairBuddy/groups/",
    "//evil.example/FairBuddy/",
    "/\\evil.example",
    "/\t/evil.example",
    "javascript:alert(1)",
    "/OtherApp/",
    "/FairBuddyEvil/",
    "/FairBuddy/../OtherApp/",
    "/FairBuddy/",
    "/FairBuddy/login/?mode=signin",
    "http://[",
  ])("replaces %j", (next) => {
    expect(safeNext(next)).toBe("/FairBuddy/groups/");
  });

  it("does not turn a path into another host without a base path", () => {
    vi.stubEnv("NEXT_PUBLIC_BASE_PATH", "");
    expect(safeNext("/.//evil.example")).toBe("/groups/");
    expect(safeNext("/friends/")).toBe("/friends/");
  });
});

describe("invites", () => {
  const code = "abcDEF123_-abcDEF123_-";

  it("are absolute and keep the code in the fragment", () => {
    vi.stubGlobal("location", { origin: "https://nobuddy.org" });
    expect(inviteUrl(code)).toBe(`https://nobuddy.org/FairBuddy/join/#${code}`);
    expect(inviteUrl(code, M)).toBe(
      `https://nobuddy.org/FairBuddy/join/#${code}.${M}`,
    );
  });

  it("are read back", () => {
    expect(parseInvite(`#${code}`)).toEqual({ code, spot: null });
    expect(parseInvite(`${code}.${M}`)).toEqual({ code, spot: M });
    expect(parseInvite(`#${code}.x`)).toEqual({ code, spot: null });
  });

  it.each(["", "#", "#short", `#${code}x`, `x#${code}`, `#${code.slice(1)}!`])(
    "refuse %j",
    (hash) => expect(parseInvite(hash)).toBeNull(),
  );
});

it("leads from an overlay back to the filtered view", () => {
  const view: GroupUrl = {
    g: "01JGDEM0GR0VP0000000000000",
    view: "balances",
    q: "pizza",
    cat: ["food"],
    by: "01JGDEM0M00000000000000001",
    from: "2026-06-01",
    to: "2026-06-30",
    kind: ["refund"],
    sort: "title",
  };
  const overlay = { e: "01JGDEM0E00000000000000001", edit: true, new: true };
  expect(withoutOverlay({ ...view, ...overlay, settle: true })).toEqual(view);
});
