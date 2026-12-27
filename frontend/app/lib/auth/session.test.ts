import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Cognito } from "./cognito";
import { AuthError, type AuthErrorCode } from "./errors";
import { authCodeOf } from "./check";
import { claimsOf, createSession, type Session, SESSION_KEY } from "./session";

const EMAIL = "ada@example.com";
const PASSWORD = "correct horse battery";
const OTHER = "another long password";

const base64Url = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");
const tokenOf = (user: string, number: number) =>
  `head.${base64Url({ sub: user, n: number, ü: "ÿ?>" })}.sign`;

/** Cognito as far as the session needs it: one account, rotating refresh tokens. */
class FakeCognito {
  accounts = new Map([[EMAIL, { password: PASSWORD, isConfirmed: true }]]);
  valid = new Set<string>();
  calls: string[] = [];
  /** Answers to the next calls of an operation. */
  faults = new Map<string, AuthError[]>();
  gate: Promise<void> | null = null;
  private count = 0;

  private async enter(name: string, ...args: string[]) {
    this.calls.push([name, ...args].join(" "));
    if (this.gate) await this.gate;
    const fault = this.faults.get(name)?.shift();
    if (fault) throw fault;
  }
  fail(name: string, code: AuthErrorCode, type = "") {
    const faults = this.faults.get(name) ?? [];
    this.faults.set(name, [...faults, new AuthError(code, type)]);
  }
  issue(email = EMAIL) {
    const number = (this.count += 1);
    const refreshToken = `${email}/refresh${number}`;
    this.valid.add(refreshToken);
    const user = email.split("@")[0]!;
    return {
      accessToken: tokenOf(user, number),
      refreshToken,
      expiresInMs: 1_800_000,
    };
  }

  readonly api: Cognito = {
    // See passkey.test.ts.
    askNewPassword: async () => "session",
    answerNewPassword: async (email) => this.issue(email),
    askPasskey: async () => null,
    answerPasskey: async (email) => this.issue(email),
    startPasskey: async () => ({}) as PublicKeyCredentialCreationOptionsJSON,
    addPasskey: async () => ({}),
    listPasskeys: async () => [],
    removePasskey: async () => ({}),
    signIn: async (email, password) => {
      await this.enter("signIn", email, password);
      const account = this.accounts.get(email);
      if (account?.password !== password) throw new AuthError("credentials");
      if (!account.isConfirmed) throw new AuthError("unconfirmed");
      return this.issue(email);
    },
    refresh: async (token) => {
      await this.enter("refresh", token);
      if (!this.valid.delete(token)) throw new AuthError("sessionEnded");
      return this.issue(token.split("/")[0]);
    },
    signUp: async (email, password) => {
      await this.enter("signUp", email, password);
      if (this.accounts.has(email)) throw new AuthError("emailTaken");
      this.accounts.set(email, { password, isConfirmed: false });
      return false;
    },
    confirm: async (email, code) => {
      await this.enter("confirm", email, code);
      const account = this.accounts.get(email)!;
      if (account.isConfirmed) {
        throw new AuthError("sessionEnded", "NotAuthorizedException");
      }
      if (code !== "123456") throw new AuthError("codeWrong");
      account.isConfirmed = true;
      return {};
    },
    resend: async (email) => {
      await this.enter("resend", email);
      return {};
    },
    forgot: async (email) => {
      await this.enter("forgot", email);
      if (this.accounts.get(email)?.isConfirmed === false) {
        throw new AuthError("unknown", "InvalidParameterException");
      }
      return {};
    },
    reset: async (email, code, password) => {
      await this.enter("reset", email, code, password);
      this.accounts.set(email, { password, isConfirmed: true });
      return {};
    },
    changePassword: async (_token, current, next) => {
      await this.enter("changePassword", current, next);
      const account = this.accounts.get(EMAIL)!;
      if (account.password !== current) throw new AuthError("currentPassword");
      account.password = next;
      return {};
    },
    getEmail: async () => {
      await this.enter("getEmail");
      return EMAIL;
    },
    changeEmail: async (_token, email) => {
      await this.enter("changeEmail", email);
      return {};
    },
    confirmEmail: async (_token, code) => {
      await this.enter("confirmEmail", code);
      return {};
    },
    revoke: async (token) => {
      await this.enter("revoke", token);
      this.valid.delete(token);
      return {};
    },
    signOutEverywhere: async () => {
      await this.enter("signOutEverywhere");
      this.valid.clear();
      return {};
    },
  };
}

let cognito: FakeCognito;
let items: Map<string, string>;
let isBlocked: boolean;
/** Then notifications cannot be ended. */
let isApiDown: boolean;
let now: number;
let stays: boolean;
let lock: Promise<unknown>;
let tabs: (() => void)[];

function open(tab = new Map<string, string>()): Session {
  let own: () => void = () => undefined;
  const check = () => {
    if (isBlocked) throw new DOMException("no", "SecurityError");
  };
  return createSession({
    cognito: cognito.api,
    storage: {
      getItem: (key) => {
        check();
        return items.get(key) ?? null;
      },
      setItem: (key, value) => {
        check();
        items.set(key, value);
      },
      removeItem: (key) => {
        check();
        items.delete(key);
      },
    },
    tab: {
      getItem: (key) => {
        check();
        return tab.get(key) ?? null;
      },
      setItem: (key, value) => {
        check();
        tab.set(key, value);
      },
      removeItem: (key) => {
        check();
        tab.delete(key);
      },
    },
    now: () => now,
    exclusive: (run) => {
      const next = lock.then(run);
      lock = next.catch(() => undefined);
      return next;
    },
    channel: {
      post: () => tabs.filter((tab) => tab !== own).forEach((tab) => tab()),
      listen: (listener) => {
        own = listener;
        tabs.push(listener);
      },
    },
    stays: () => stays,
    removePushes: async (accessToken) => {
      cognito.calls.push(`removePushes ${accessToken}`);
      if (isApiDown) throw new Error("down");
    },
  });
}

const stored = () =>
  (JSON.parse(items.get(SESSION_KEY) ?? "{}") as { refreshToken?: string })
    .refreshToken ?? null;
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: AuthError) => error.code,
  );
const countOf = (name: string) =>
  cognito.calls.filter((call) => call.startsWith(name)).length;

beforeEach(() => {
  cognito = new FakeCognito();
  items = new Map();
  isBlocked = false;
  isApiDown = false;
  now = 1_000_000;
  stays = false;
  lock = Promise.resolve();
  tabs = [];
});

describe("signing in", () => {
  it("starts signed out", () => {
    expect(open().getState()).toEqual({
      status: "signed-out",
      user: null,
      ended: false,
      stays: false,
    });
  });

  it("keeps everything in memory unless asked to stay", async () => {
    const session = open();
    const listener = vi.fn();
    session.subscribe(listener);
    await session.signIn("  Ada@Example.com ", PASSWORD, false);
    expect(cognito.calls).toEqual([`signIn ${EMAIL} ${PASSWORD}`]);
    expect(session.getState()).toEqual({
      status: "signed-in",
      user: "ada",
      ended: false,
      stays: false,
    });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(items.size).toBe(0);
    expect(open().getState().status).toBe("signed-out");
  });

  it("knows after a reload why nobody is signed in any more", async () => {
    const tab = new Map<string, string>();
    const session = open(tab);
    await session.signIn(EMAIL, PASSWORD, false);
    const again = open(tab);
    expect(again.getState()).toMatchObject({
      status: "signed-out",
      ended: "reload",
    });
    // Another tab has lost nothing.
    expect(open().getState().ended).toBe(false);

    await again.signIn(EMAIL, PASSWORD, true);
    expect(again.getState().ended).toBe(false);
    const stayed = open(tab);
    expect(stayed.getState()).toMatchObject({
      status: "signed-in",
      ended: false,
    });
    await stayed.signOut();
    expect(open(tab).getState().ended).toBe(false);
  });

  it("does not call signing out a reload", async () => {
    const tab = new Map<string, string>();
    const session = open(tab);
    await session.signIn(EMAIL, PASSWORD, false);
    await session.signOut();
    expect(open(tab).getState().ended).toBe(false);
  });

  it("stores only the refresh token when asked to stay", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, true);
    expect(session.getState().stays).toBe(true);
    expect(items.get(SESSION_KEY)).toBe(
      `{"v":1,"refreshToken":"${EMAIL}/refresh1"}`,
    );
    const again = open();
    expect(again.getState()).toEqual({
      status: "signed-in",
      user: null,
      ended: false,
      stays: true,
    });
    await again.getAccessToken();
    expect(again.getState().user).toBe("ada");
  });

  it("forgets the stored token when signing in without staying", async () => {
    await open().signIn(EMAIL, PASSWORD, true);
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    expect(items.size).toBe(0);
    expect(session.getState().stays).toBe(false);
  });

  it("leaves the token of another tab alone", async () => {
    const session = open();
    await open().signIn(EMAIL, PASSWORD, true);
    await session.signIn(EMAIL, PASSWORD, false);
    expect(stored()).toBe(`${EMAIL}/refresh1`);
  });

  it("works for this visit when storage is blocked", async () => {
    isBlocked = true;
    const session = open();
    await session.signIn(EMAIL, PASSWORD, true);
    expect(session.getState()).toMatchObject({
      status: "signed-in",
      stays: false,
    });
    now += 1_800_000;
    expect(await session.getAccessToken()).toBe(tokenOf("ada", 2));
  });

  it.each(["nonsense", "[]", '{"v":2,"refreshToken":"x"}', '{"v":1}', "null"])(
    "ignores %s in the storage",
    (value) => {
      items.set(SESSION_KEY, value);
      expect(open().getState().status).toBe("signed-out");
    },
  );

  it("passes errors on", async () => {
    const session = open();
    expect(await codeOf(session.signIn(EMAIL, "wrong", false))).toBe(
      "credentials",
    );
    expect(session.getState().status).toBe("signed-out");
    expect(countOf("resend")).toBe(0);
  });

  it("sends a new code when the address was never confirmed", async () => {
    cognito.accounts.get(EMAIL)!.isConfirmed = false;
    const session = open();
    expect(await codeOf(session.signIn(EMAIL, PASSWORD, true))).toBe(
      "unconfirmed",
    );
    expect(countOf("resend")).toBe(1);
    expect(await session.confirm(EMAIL, " 123456 ")).toBe("signed-in");
    expect(session.getState().stays).toBe(true);
  });
});

describe("signing up", () => {
  const NEW = "ben@example.com";

  it("asks for the code, then signs in without the password", async () => {
    const session = open();
    expect(await session.signUp(" Ben@example.com", PASSWORD, true)).toBe(
      "confirm",
    );
    expect(session.getState().status).toBe("signed-out");
    expect(await codeOf(session.confirm(NEW, "000000"))).toBe("codeWrong");
    expect(await session.confirm("BEN@example.com", "123456")).toBe(
      "signed-in",
    );
    expect(session.getState()).toMatchObject({ user: "ben", stays: true });
    expect(JSON.stringify([...items])).not.toContain(PASSWORD);
  });

  it("takes the invite along", async () => {
    const signUp = vi.spyOn(cognito.api, "signUp");
    await open().signUp(NEW, PASSWORD, true, "the code");
    expect(signUp).toHaveBeenCalledExactlyOnceWith(NEW, PASSWORD, "the code");
  });

  it("signs in at once when no code is needed", async () => {
    vi.spyOn(cognito.api, "signUp").mockImplementation(async (email) => {
      cognito.accounts.set(email, { password: PASSWORD, isConfirmed: true });
      return true;
    });
    const session = open();
    expect(await session.signUp(NEW, PASSWORD, false)).toBe("signed-in");
    expect(session.getState().user).toBe("ben");
  });

  it("is a sign-in for somebody who has the account already", async () => {
    const session = open();
    expect(await session.signUp(EMAIL, PASSWORD, true)).toBe("signed-in");
    expect(session.getState()).toMatchObject({ user: "ada", stays: true });
  });

  it("goes on with the code when the first try was not finished", async () => {
    await open().signUp(NEW, PASSWORD, false);
    const session = open();
    expect(await session.signUp(NEW, PASSWORD, false)).toBe("confirm");
    expect(countOf("resend")).toBe(1);
    expect(await session.confirm(NEW, "123456")).toBe("signed-in");
  });

  it("tells that the address is taken when the password is another one", async () => {
    expect(await codeOf(open().signUp(EMAIL, OTHER, false))).toBe("emailTaken");
  });

  it("passes other errors on", async () => {
    const session = open();
    cognito.fail("signUp", "passwordWeak");
    expect(await codeOf(session.signUp(NEW, "short", false))).toBe(
      "passwordWeak",
    );
    cognito.fail("signIn", "offline");
    expect(await codeOf(session.signUp(EMAIL, PASSWORD, false))).toBe(
      "offline",
    );
  });

  it("asks for the password after a reload", async () => {
    await open().signUp(NEW, PASSWORD, false);
    const session = open();
    expect(await session.confirm(NEW, "123456")).toBe("password-needed");
    expect(session.getState().status).toBe("signed-out");
  });

  it("goes on when the answer to the code got lost", async () => {
    const session = open();
    await session.signUp(NEW, PASSWORD, false);
    cognito.accounts.get(NEW)!.isConfirmed = true;
    expect(await session.confirm(NEW, "123456")).toBe("signed-in");
  });

  it("asks for the password when the remembered one is not right", async () => {
    const session = open();
    await session.signUp(NEW, PASSWORD, false);
    cognito.accounts.get(NEW)!.password = OTHER;
    expect(await session.confirm(NEW, "123456")).toBe("password-needed");
    // It is forgotten then.
    const signIns = countOf("signIn");
    expect(await session.confirm(NEW, "123456")).toBe("password-needed");
    expect(countOf("signIn")).toBe(signIns);
  });

  it("can repeat the sign-in after the code when the connection breaks", async () => {
    const session = open();
    await session.signUp(NEW, PASSWORD, false);
    cognito.fail("signIn", "offline");
    expect(await codeOf(session.confirm(NEW, "123456"))).toBe("offline");
    expect(await session.confirm(NEW, "123456")).toBe("signed-in");
  });

  it("sends another code", async () => {
    await open().signUp(NEW, PASSWORD, false);
    expect(await open().resend(" BEN@example.com ")).toBeUndefined();
    expect(cognito.calls.at(-1)).toBe(`resend ${NEW}`);
  });
});

describe("a forgotten password", () => {
  it("is reset, which ends all other sessions", async () => {
    const old = open();
    await old.signIn(EMAIL, PASSWORD, false);
    const session = open();
    stays = true;
    expect(await session.forgot(" ADA@example.com")).toBe("reset");
    await session.reset(EMAIL, " 123456 ", OTHER);
    expect(cognito.calls).toContain(`reset ${EMAIL} 123456 ${OTHER}`);
    expect(session.getState()).toMatchObject({ user: "ada", stays: true });
    now += 1_800_000;
    expect(await codeOf(old.getAccessToken())).toBe("sessionEnded");
    expect(await session.getAccessToken()).toBe(tokenOf("ada", 4));
  });

  it("confirms the address first when that never happened", async () => {
    cognito.accounts.get(EMAIL)!.isConfirmed = false;
    const session = open();
    expect(await session.forgot(EMAIL)).toBe("confirm");
    expect(countOf("resend")).toBe(1);
    expect(await session.confirm(EMAIL, "123456")).toBe("password-needed");
    expect(await session.forgot(EMAIL)).toBe("reset");
    expect(countOf("resend")).toBe(1);
  });

  it("does not sign in with a password from before", async () => {
    cognito.accounts.get(EMAIL)!.isConfirmed = false;
    const session = open();
    await codeOf(session.signIn(EMAIL, PASSWORD, false));
    await session.forgot(EMAIL);
    expect(await session.confirm(EMAIL, "123456")).toBe("password-needed");
  });

  it("passes errors on", async () => {
    const session = open();
    cognito.fail("forgot", "tooMany");
    expect(await codeOf(session.forgot(EMAIL))).toBe("tooMany");
    expect(countOf("resend")).toBe(0);
    cognito.fail("reset", "codeWrong");
    expect(await codeOf(session.reset(EMAIL, "1", OTHER))).toBe("codeWrong");
    expect(countOf("signIn")).toBe(0);
  });

  it("does not need another code when only the sign-in failed", async () => {
    const session = open();
    cognito.fail("signIn", "offline");
    expect(await codeOf(session.reset(EMAIL, "123456", OTHER))).toBe("offline");
    await session.reset(EMAIL, "123456", OTHER);
    expect(countOf("reset")).toBe(1);
    expect(session.getState().status).toBe("signed-in");
    // Another password is another reset.
    await session.reset(EMAIL, "123456", PASSWORD);
    await session.reset(EMAIL, "123456", PASSWORD);
    expect(countOf("reset")).toBe(3);
  });

  it("does not mind when the other sessions cannot be ended", async () => {
    const session = open();
    cognito.fail("signOutEverywhere", "offline");
    await session.reset(EMAIL, "123456", OTHER);
    expect(session.getState().status).toBe("signed-in");
  });

  it("says when the other sessions could not be ended", async () => {
    const session = open();
    cognito.fail("signOutEverywhere", "tooMany");
    cognito.fail("signOutEverywhere", "tooMany");
    expect(await session.reset(EMAIL, "123456", OTHER)).toBe(false);
    expect(session.getState().status).toBe("signed-in");
    expect(await session.reset(EMAIL, "123456", PASSWORD)).toBe(true);
  });

  it("ends the other sessions also when their notifications go on, and says so", async () => {
    isApiDown = true;
    const session = open();
    expect(await session.reset(EMAIL, "123456", OTHER)).toBe(false);
    expect(countOf("removePushes")).toBe(1);
    expect(countOf("signOutEverywhere")).toBe(1);
    expect(session.getState().status).toBe("signed-in");
  });
});

describe("the account", () => {
  it("gets a new password and keeps this session only", async () => {
    const other = open();
    await other.signIn(EMAIL, PASSWORD, false);
    const session = open();
    await session.signIn(EMAIL, PASSWORD, true);
    await session.changePassword(PASSWORD, OTHER);
    expect(session.getState()).toMatchObject({ user: "ada", stays: true });
    now += 1_800_000;
    await session.getAccessToken();
    expect(await codeOf(other.getAccessToken())).toBe("sessionEnded");
  });

  it("ends the notifications first, and says that this device is signed in anew", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, true);
    const listener = vi.fn();
    session.subscribe(listener);
    await session.changePassword(PASSWORD, OTHER);
    expect(cognito.calls.slice(-4)).toEqual([
      `signIn ${EMAIL} ${OTHER}`,
      `removePushes ${tokenOf("ada", 2)}`,
      "signOutEverywhere",
      `signIn ${EMAIL} ${OTHER}`,
    ]);
    // The registration of this device is renewed then.
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the old password when the current one is wrong", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    expect(await codeOf(session.changePassword("wrong", OTHER))).toBe(
      "currentPassword",
    );
    expect(countOf("signOutEverywhere")).toBe(0);
  });

  it("has a new password also when what follows fails", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    cognito.fail("signIn", "offline");
    expect(await session.changePassword(PASSWORD, OTHER)).toBe(false);
    expect(cognito.accounts.get(EMAIL)?.password).toBe(OTHER);
  });

  it.each([
    [1, true],
    [2, false],
  ])(
    "tries twice to end the other sessions: after %i failures it is %s",
    async (failures, isAlone) => {
      const other = open();
      await other.signIn(EMAIL, PASSWORD, false);
      const session = open();
      await session.signIn(EMAIL, PASSWORD, false);
      for (let count = 0; count < failures; count += 1) {
        cognito.fail("signOutEverywhere", "offline");
      }
      expect(await session.changePassword(PASSWORD, OTHER)).toBe(isAlone);
      expect(countOf("signOutEverywhere")).toBe(2);
      expect(session.getState().status).toBe("signed-in");
      const rest = other.getAccessToken(true).then(() => null, authCodeOf);
      expect(await rest).toBe(isAlone ? "sessionEnded" : null);
    },
  );

  it("tells and changes the address", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    expect(await session.getEmail()).toBe(EMAIL);
    expect(await session.changeEmail(" New@Example.com ")).toBeUndefined();
    expect(cognito.calls.at(-1)).toBe("changeEmail new@example.com");
    expect(await session.confirmEmail(" 123456 ")).toBeUndefined();
    expect(cognito.calls.at(-1)).toBe("confirmEmail 123456");
  });
});

describe("access tokens", () => {
  it("are used until a minute before they expire", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    now += 1_800_000 - 60_001;
    expect(await session.getAccessToken()).toBe(tokenOf("ada", 1));
    now += 1;
    expect(await session.getAccessToken()).toBe(tokenOf("ada", 2));
    expect(await session.getAccessToken(true)).toBe(tokenOf("ada", 3));
  });

  it("are refreshed once for many callers", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, true);
    now += 1_800_000;
    const all = await Promise.all(
      [1, 2, 3].map(() => session.getAccessToken()),
    );
    expect(new Set(all).size).toBe(1);
    expect(countOf("refresh")).toBe(1);
    expect(stored()).toBe(`${EMAIL}/refresh2`);
  });

  it("are refreshed in turn by two tabs", async () => {
    await open().signIn(EMAIL, PASSWORD, true);
    const [one, two] = [open(), open()];
    await Promise.all([one.getAccessToken(), two.getAccessToken()]);
    expect(cognito.calls.slice(1)).toEqual([
      `refresh ${EMAIL}/refresh1`,
      `refresh ${EMAIL}/refresh2`,
    ]);
    expect(stored()).toBe(`${EMAIL}/refresh3`);
  });

  it.each<AuthErrorCode>(["offline", "tooMany", "unknown"])(
    "can fail with %s without ending the session",
    async (code) => {
      await open().signIn(EMAIL, PASSWORD, true);
      const session = open();
      cognito.fail("refresh", code);
      expect(await codeOf(session.getAccessToken())).toBe(code);
      expect(session.getState().status).toBe("signed-in");
      expect(await session.getAccessToken()).toBe(tokenOf("ada", 2));
    },
  );

  it("end the session when they are refused for good", async () => {
    await open().signIn(EMAIL, PASSWORD, true);
    const session = open();
    const signedOut = vi.fn();
    session.onSignOut(signedOut);
    cognito.valid.clear();
    expect(await codeOf(session.getAccessToken())).toBe("sessionEnded");
    expect(countOf("refresh")).toBe(1);
    expect(session.getState()).toEqual({
      status: "signed-out",
      user: null,
      ended: true,
      stays: false,
    });
    expect(items.size).toBe(0);
    // What is not sent yet has to wait for this person.
    expect(signedOut).not.toHaveBeenCalled();
    await session.signIn(EMAIL, PASSWORD, false);
    expect(session.getState().ended).toBe(false);
  });

  it("use the token another tab has just stored", async () => {
    await open().signIn(EMAIL, PASSWORD, true);
    const session = open();
    const next = cognito.issue().refreshToken;
    const refresh = cognito.api.refresh;
    vi.spyOn(cognito.api, "refresh").mockImplementationOnce(async () => {
      items.set(SESSION_KEY, JSON.stringify({ v: 1, refreshToken: next }));
      throw new AuthError("sessionEnded");
    });
    await session.getAccessToken();
    expect(cognito.api.refresh).not.toBe(refresh);
    expect(session.getState()).toMatchObject({ user: "ada" });
  });

  it("give up after one more try", async () => {
    await open().signIn(EMAIL, PASSWORD, true);
    const session = open();
    let number = 0;
    const refresh = vi
      .spyOn(cognito.api, "refresh")
      .mockImplementation(async () => {
        const refreshToken = `other${(number += 1)}`;
        items.set(SESSION_KEY, JSON.stringify({ v: 1, refreshToken }));
        throw new AuthError("sessionEnded");
      });
    expect(await codeOf(session.getAccessToken())).toBe("sessionEnded");
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("do not exist for somebody who is signed out", async () => {
    expect(await codeOf(open().getAccessToken())).toBe("sessionEnded");
    expect(cognito.calls).toEqual([]);
  });

  it("have no user when they cannot be read", async () => {
    vi.spyOn(cognito.api, "signIn").mockResolvedValue({
      ...cognito.issue(),
      accessToken: "opaque",
    });
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    expect(session.getState()).toMatchObject({
      status: "signed-in",
      user: null,
    });
  });
});

describe("what passkeys need", () => {
  it.each([true, false])(
    "signs in with tokens that somebody else gets, stay: %s",
    async (stay) => {
      const session = open();
      await session.enter(
        (cognito) => cognito.answerPasskey(EMAIL, "", {}),
        stay,
      );
      expect(session.getState()).toEqual({
        status: "signed-in",
        user: "ada",
        ended: false,
        stays: stay,
      });
      expect(stored()).toBe(stay ? `${EMAIL}/refresh1` : null);
      await session.getAccessToken(true);
      expect(countOf("refresh")).toBe(1);
    },
  );

  it("stays signed out when that fails", async () => {
    const session = open();
    const failed = session.enter(async () => {
      throw new AuthError("cancelled");
    }, true);
    expect(await codeOf(failed)).toBe("cancelled");
    expect(session.getState().status).toBe("signed-out");
    expect(items.size).toBe(0);
  });

  it("takes nobody in who has gone another way", async () => {
    const session = open();
    const gone = new AbortController();
    const failed = session.enter(
      async (cognito) => {
        gone.abort();
        return cognito.answerPasskey(EMAIL, "", {});
      },
      true,
      gone.signal,
    );
    expect(await codeOf(failed)).toBe("cancelled");
    expect(session.getState().status).toBe("signed-out");
    expect(items.size).toBe(0);
    // Nobody could end these tokens later.
    expect(cognito.calls).toEqual([`revoke ${EMAIL}/refresh1`]);
  });

  it("does not take the place of somebody who came in meanwhile", async () => {
    cognito.accounts.set("ben@example.com", {
      password: OTHER,
      isConfirmed: true,
    });
    cognito.fail("revoke", "offline");
    const session = open();
    let answer = (): void => undefined;
    const late = session.enter(async (cognito) => {
      await new Promise<void>((resolve) => (answer = resolve));
      return cognito.answerPasskey(EMAIL, "", {});
    }, true);
    await session.signIn("ben@example.com", OTHER, false);
    answer();
    expect(await codeOf(late)).toBe("cancelled");
    expect(session.getState()).toMatchObject({ user: "ben", stays: false });
  });

  it.each([true, false])(
    "signs in anew with the password, alone: %s",
    async (alone) => {
      const other = open();
      await other.signIn(EMAIL, PASSWORD, false);
      const session = open();
      await session.signIn(EMAIL, PASSWORD, true);
      const listener = vi.fn();
      session.subscribe(listener);
      await session.renew(PASSWORD, alone);
      // The server may just have forgotten this device, too, so it has to register anew.
      expect(listener).toHaveBeenCalledTimes(1);
      expect(session.getState()).toMatchObject({ user: "ada", stays: true });
      expect(stored()).toBe(`${EMAIL}/refresh3`);
      expect(await session.getAccessToken(true)).toBe(tokenOf("ada", 4));
      expect(countOf("signOutEverywhere")).toBe(alone ? 1 : 0);
      expect(countOf("removePushes")).toBe(alone ? 1 : 0);
      const rest = other.getAccessToken(true).then(() => null, authCodeOf);
      expect(await rest).toBe(alone ? "sessionEnded" : null);
    },
  );

  it("asks for the right password", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    expect(await codeOf(session.renew(OTHER))).toBe("currentPassword");
    cognito.fail("signIn", "locked");
    expect(await codeOf(session.renew(PASSWORD))).toBe("locked");
    expect(session.getState()).toMatchObject({ status: "signed-in" });
    expect(await session.getAccessToken()).toBe(tokenOf("ada", 1));
  });

  it("says when the others could not be signed out", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    cognito.fail("signOutEverywhere", "tooMany");
    expect(await codeOf(session.renew(PASSWORD, true))).toBe("tooMany");
    expect(countOf("signIn")).toBe(1);
  });

  it.each([
    ["head.bnVsbA.sign", {}],
    ["opaque", {}],
    [
      `head.${base64Url({ sub: "ada", auth_time: 7 })}.sign`,
      { sub: "ada", auth_time: 7 },
    ],
  ])("reads the claims of %s", (token, claims) => {
    expect(claimsOf(token)).toEqual(claims);
  });

  it("runs an operation with a token that has not expired", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    now += 1_800_000;
    const token = await session.run(async (_, accessToken) => accessToken);
    expect(token).toBe(tokenOf("ada", 2));
    expect(await session.run((cognito) => cognito.listPasskeys(""))).toEqual(
      [],
    );
  });

  it("runs nothing for somebody who is signed out", async () => {
    const call = vi.fn();
    expect(await codeOf(open().run(call))).toBe("sessionEnded");
    expect(call).not.toHaveBeenCalled();
  });
});

describe("signing out", () => {
  it("clears this device, the other tabs and the token", async () => {
    const other = open();
    await other.signIn(EMAIL, PASSWORD, false);
    const session = open();
    await session.signIn(EMAIL, PASSWORD, true);
    const [here, there] = [vi.fn(), vi.fn()];
    session.onSignOut(here);
    other.onSignOut(there);
    await session.signOut();
    expect(here).toHaveBeenCalledTimes(1);
    expect(there).toHaveBeenCalledTimes(1);
    for (const { getState } of [session, other]) {
      expect(getState()).toMatchObject({ status: "signed-out", ended: false });
    }
    expect(items.size).toBe(0);
    expect(cognito.calls.at(-1)).toBe(`revoke ${EMAIL}/refresh2`);
    expect(countOf("signOutEverywhere")).toBe(0);
  });

  it("revokes the token that another tab has renewed", async () => {
    await open().signIn(EMAIL, PASSWORD, true);
    const [one, two] = [open(), open()];
    await one.getAccessToken();
    await two.getAccessToken();
    await one.signOut();
    expect(cognito.calls.at(-1)).toBe(`revoke ${EMAIL}/refresh3`);
  });

  it("does not wait for the server", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    cognito.gate = new Promise(() => undefined);
    await session.signOut();
    expect(session.getState().status).toBe("signed-out");
  });

  it("does not mind when the server cannot be reached", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    cognito.fail("revoke", "offline");
    await session.signOut();
    expect(session.getState().status).toBe("signed-out");
  });

  it("everywhere tells the server first, and stays when that fails", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    cognito.fail("signOutEverywhere", "offline");
    expect(await codeOf(session.signOut(true))).toBe("offline");
    expect(session.getState().status).toBe("signed-in");
    await session.signOut(true);
    expect(session.getState().status).toBe("signed-out");
  });

  it("everywhere means the notifications too, and stays when they go on", async () => {
    isApiDown = true;
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    await expect(session.signOut(true)).rejects.toThrow("down");
    expect(countOf("signOutEverywhere")).toBe(0);
    expect(session.getState().status).toBe("signed-in");
    isApiDown = false;
    await session.signOut(true);
    expect(session.getState().status).toBe("signed-out");
    expect(countOf("removePushes")).toBe(2);
  });

  it("is not taken back by a refresh that was under way", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, true);
    let openGate = () => undefined as void;
    cognito.gate = new Promise((resolve) => (openGate = resolve));
    const token = codeOf(session.getAccessToken(true));
    await vi.waitFor(() => expect(countOf("refresh")).toBe(1));
    await session.signOut();
    openGate();
    expect(await token).toBe("sessionEnded");
    await vi.waitFor(() => expect(countOf("revoke")).toBe(2));
    expect(session.getState()).toMatchObject({
      status: "signed-out",
      ended: false,
    });
    expect(items.size).toBe(0);
  });

  it("stops telling who does not listen any more", async () => {
    const session = open();
    await session.signIn(EMAIL, PASSWORD, false);
    const [state, signOut] = [vi.fn(), vi.fn()];
    session.subscribe(state)();
    session.onSignOut(signOut)();
    await session.signOut();
    expect(state).not.toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
  });
});
