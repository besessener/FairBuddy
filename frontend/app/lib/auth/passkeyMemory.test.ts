import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  canUsePasskeys,
  changeKnownEmail,
  declinePasskey,
  forgetPasskey,
  forgetPasskeys,
  hasDeclinedPasskey,
  knownPasskey,
  rememberPasskey,
} from "./passkeyMemory";

const KEY = "fairbuddy.passkey";
const EMAIL = "ada@example.com";

let items: Map<string, string>;
let isBlocked: boolean;

beforeEach(() => {
  items = new Map();
  isBlocked = false;
  const check = () => {
    if (isBlocked) throw new DOMException("no", "SecurityError");
  };
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (check(), items.get(key) ?? null),
    setItem: (key: string, value: string) => (check(), items.set(key, value)),
    removeItem: (key: string) => (check(), items.delete(key)),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("where passkeys work", () => {
  const on = (hostname: string, domain: string, browser: object) => {
    vi.stubEnv("NEXT_PUBLIC_PASSKEY_DOMAIN", domain);
    vi.stubGlobal("location", { hostname });
    vi.stubGlobal("window", browser);
    return canUsePasskeys();
  };
  const able = { PublicKeyCredential: class {} };

  it("is the domain they belong to, and what is below it", () => {
    expect(on("example.com", "example.com", able)).toBe(true);
    expect(on("app.example.com", "example.com", able)).toBe(true);
    expect(on("notexample.com", "example.com", able)).toBe(false);
    expect(on("example.com", "app.example.com", able)).toBe(false);
  });
  it("is nowhere in a build without a domain, or in an old browser", () => {
    expect(on("example.com", "", able)).toBe(false);
    expect(on("example.com", "example.com", {})).toBe(false);
  });
});

describe("the address", () => {
  const phone = { id: "phone", isHere: true };
  const key = { id: "key", isHere: false };

  it("is remembered with the passkeys used here", () => {
    expect(knownPasskey()).toBeNull();
    rememberPasskey("ada", EMAIL, phone);
    rememberPasskey("ada", EMAIL, key);
    rememberPasskey("ada", EMAIL, { ...phone });
    expect(knownPasskey()).toEqual({
      user: "ada",
      email: EMAIL,
      passkeys: [key, phone],
    });
    expect([...items.keys()]).toEqual([KEY]);
  });

  it("can come without a passkey, and keeps those it had", () => {
    rememberPasskey("ada", EMAIL);
    expect(knownPasskey()).toMatchObject({ email: EMAIL, passkeys: [] });
    rememberPasskey("ada", EMAIL, phone);
    rememberPasskey("ada", EMAIL);
    expect(knownPasskey()?.passkeys).toEqual([phone]);
  });

  it("is that of the last person", () => {
    rememberPasskey("ada", EMAIL, phone);
    rememberPasskey("ben", "ben@example.com", key);
    expect(knownPasskey()).toEqual({
      user: "ben",
      email: "ben@example.com",
      passkeys: [key],
    });
  });

  it("goes with the last passkey used here", () => {
    forgetPasskey("phone");
    expect(items.size).toBe(0);
    rememberPasskey("ada", EMAIL, phone);
    rememberPasskey("ada", EMAIL, key);
    forgetPasskey("another");
    forgetPasskey("phone");
    expect(knownPasskey()?.passkeys).toEqual([key]);
    forgetPasskey("key");
    expect(items.size).toBe(0);
  });

  it("stays when one of another device goes, also when nobody can tell which is here", () => {
    rememberPasskey("ada", EMAIL);
    forgetPasskey("another");
    expect(knownPasskey()).toMatchObject({ email: EMAIL, passkeys: [] });
  });

  it("goes when somebody wants another one", () => {
    rememberPasskey("ada", EMAIL, phone);
    forgetPasskeys();
    expect(items.size).toBe(0);
  });

  it("follows a new one, and goes with the account, but only of this person", () => {
    changeKnownEmail("ada", "new@example.com");
    expect(items.size).toBe(0);
    rememberPasskey("ada", EMAIL, phone);
    changeKnownEmail("ben", "ben@example.com");
    changeKnownEmail("ben", null);
    expect(knownPasskey()?.email).toBe(EMAIL);
    changeKnownEmail("ada", "New@Example.com");
    expect(knownPasskey()).toEqual({
      user: "ada",
      email: "new@example.com",
      passkeys: [phone],
    });
    changeKnownEmail("ada", null);
    expect(items.size).toBe(0);
  });

  it.each(["{", "null", "7", '{"email":"a@b.c"}', '{"passkeys":[]}'])(
    "is not known from %s",
    (text) => {
      items.set(KEY, text);
      expect(knownPasskey()).toBeNull();
    },
  );
});

it("remembers “Not now” for good", () => {
  expect(hasDeclinedPasskey()).toBe(false);
  declinePasskey();
  expect(hasDeclinedPasskey()).toBe(true);
  expect(items.get("fairbuddy.passkey-declined")).toBe("true");
  forgetPasskeys();
  expect(hasDeclinedPasskey()).toBe(true);
});

it("does without a storage", () => {
  isBlocked = true;
  rememberPasskey("ada", EMAIL);
  forgetPasskeys();
  declinePasskey();
  expect(knownPasskey()).toBeNull();
  expect(hasDeclinedPasskey()).toBe(false);
});
