import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Cognito, Passkey } from "./cognito";
import contract from "./cognito.contract.json";
import { AuthError, type AuthErrorCode } from "./errors";
import {
  createPasskeys,
  type PasskeyApi,
  type PasskeyPorts,
  passkeysOf,
} from "./passkey";
import { forgetPasskeys, knownPasskey, rememberPasskey } from "./passkeyMemory";
import type { Session } from "./session";

const EMAIL = "ada@example.com";
const TOKENS = { accessToken: "a", refreshToken: "r", expiresInMs: 1 };
const PHONE = { id: "phone", rpId: "localhost", name: "Phone", addedAt: 1 };

const creation = contract.operations.find(
  ({ operation }) => operation === "StartWebAuthnRegistration",
)!.response.CredentialCreationOptions as PublicKeyCredentialCreationOptionsJSON;
const request: PublicKeyCredentialRequestOptionsJSON = {
  challenge: "-_8",
  rpId: "localhost",
  allowCredentials: [{ type: "public-key", id: "AAEC" }],
  userVerification: "required",
};

/** An access token of somebody who signed in so many minutes ago. */
const tokenAfter = (minutes: number) => {
  const claims = { auth_time: Date.now() / 1000 - minutes * 60 };
  return `head.${btoa(JSON.stringify(claims))}.sign`;
};
const bytes = (...values: number[]) => new Uint8Array(values);
/** A passkey as the browser gives it. */
const credentialOf = (id: string, attachment: string | null = "platform") => ({
  id,
  toJSON: () => ({ id, authenticatorAttachment: attachment, native: true }),
});

let items: Map<string, string>;
let cognito: { [K in keyof Cognito]: ReturnType<typeof vi.fn> };
let credentials: {
  create: ReturnType<typeof vi.fn>;
  get: ReturnType<typeof vi.fn>;
};
let enter: ReturnType<typeof vi.fn>;
let session: Session;
let state: { user: string | null; stays: boolean };
let token: string;

const open = (api: PasskeyApi = {}) =>
  createPasskeys({
    session,
    credentials: credentials as PasskeyPorts["credentials"],
    api,
  });
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (error: AuthError) => error.code,
  );

beforeEach(() => {
  items = new Map();
  state = { user: "ada", stays: false };
  token = tokenAfter(9);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => items.set(key, value),
    removeItem: (key: string) => items.delete(key),
  });
  cognito = {
    askPasskey: vi.fn(async () => ({ session: "once", options: request })),
    answerPasskey: vi.fn(async () => TOKENS),
    startPasskey: vi.fn(async () => creation),
    addPasskey: vi.fn(async () => ({})),
    listPasskeys: vi.fn(async (): Promise<Passkey[]> => [PHONE]),
    removePasskey: vi.fn(async () => ({})),
    getEmail: vi.fn(async () => EMAIL),
  } as unknown as typeof cognito;
  credentials = {
    create: vi.fn(async () => credentialOf("phone")),
    get: vi.fn(async () => credentialOf("phone")),
  };
  enter = vi.fn(async (ask: Parameters<Session["enter"]>[0]) => {
    await ask(cognito as unknown as Cognito);
  });
  session = {
    getState: () => state,
    enter,
    run: (call: Parameters<Session["run"]>[0]) =>
      call(cognito as unknown as Cognito, token),
  } as unknown as Session;
});
afterEach(() => vi.unstubAllGlobals());

describe("signing in", () => {
  it("answers the challenge and remembers the address", async () => {
    const { signal } = new AbortController();
    await open().signIn("  Ada@Example.com ", true, signal);
    expect(enter).toHaveBeenCalledWith(expect.any(Function), true, signal);
    expect(credentials.get.mock.lastCall![0]).toMatchObject({ signal });
    expect(cognito.askPasskey).toHaveBeenCalledWith(EMAIL);
    expect(cognito.answerPasskey).toHaveBeenCalledWith(EMAIL, "once", {
      id: "phone",
      authenticatorAttachment: "platform",
      native: true,
    });
    expect(knownPasskey()).toEqual({
      user: "ada",
      email: EMAIL,
      passkeys: [{ id: "phone", isHere: true }],
    });
  });

  it("leaves nothing here when the passkey is on another device", async () => {
    credentials.get.mockResolvedValue(credentialOf("far", "cross-platform"));
    await open().signIn(EMAIL, false);
    expect(enter.mock.lastCall![1]).toBe(false);
    expect(items.size).toBe(0);
    // Whoever stays signed in is at a device of their own.
    state.stays = true;
    await open().signIn(EMAIL, true);
    expect(knownPasskey()?.passkeys).toEqual([{ id: "far", isHere: false }]);
  });

  it("asks nobody for an address without a passkey, and forgets it", async () => {
    cognito.askPasskey.mockResolvedValue(null);
    expect(await codeOf(open().signIn(EMAIL, true))).toBe("noPasskey");
    rememberPasskey("ben", "ben@example.com");
    expect(await codeOf(open().signIn(EMAIL, true))).toBe("noPasskey");
    expect(knownPasskey()?.email).toBe("ben@example.com");
    expect(await codeOf(open().signIn("ben@example.com", true))).toBe(
      "noPasskey",
    );
    expect(knownPasskey()).toBeNull();
    expect(credentials.get).not.toHaveBeenCalled();
  });

  it("remembers nothing when Cognito refuses", async () => {
    cognito.answerPasskey.mockRejectedValue(new AuthError("passkeyRefused"));
    expect(await codeOf(open().signIn(EMAIL, true))).toBe("passkeyRefused");
    expect(items.size).toBe(0);
  });

  it.each<[AuthErrorCode, AuthErrorCode]>([
    ["credentials", "passkeyRefused"],
    ["unconfirmed", "noPasskey"],
    ["locked", "locked"],
    ["tooMany", "tooMany"],
  ])("means without a password by %s: %s", async (code, shown) => {
    cognito.askPasskey.mockRejectedValue(new AuthError(code, "Type"));
    await expect(open().signIn(EMAIL, true)).rejects.toMatchObject({
      code: shown,
      type: "Type",
    });
  });

  it("passes on that there is no connection", async () => {
    cognito.askPasskey.mockRejectedValue(new AuthError("offline"));
    expect(await codeOf(open().signIn(EMAIL, true))).toBe("offline");
    expect(credentials.get).not.toHaveBeenCalled();
  });
});

describe("signing in without an address", () => {
  const SUB = "0f8b-ada";
  const HANDLE = btoa(SUB);
  /** What the browser gives when somebody has chosen that passkey. */
  const chosen = (id: string, userHandle: string | undefined = HANDLE) => ({
    id,
    toJSON: () => ({
      id,
      authenticatorAttachment: "platform",
      response: { userHandle },
    }),
  });
  const questionOf = (call: number) =>
    credentials.get.mock.calls[call]![0].publicKey;

  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_PASSKEY_DOMAIN", "fair.example.org");
    credentials.get.mockResolvedValue(chosen("AAEC"));
    cognito.askPasskey.mockResolvedValue({
      session: "once",
      options: {
        ...request,
        allowCredentials: [
          { type: "public-key", id: "BBBB" },
          { type: "public-key", id: "AAEC" },
        ],
      },
    });
  });
  afterEach(() => vi.unstubAllEnvs());

  it("asks the passkey whose it is, then for that one, and remembers the address", async () => {
    const onAgain = vi.fn(() => expect(credentials.get).toHaveBeenCalledOnce());
    const { signal } = new AbortController();
    await open().signIn(" ", true, signal, onAgain);
    expect(questionOf(0)).toEqual({
      challenge: expect.any(Uint8Array),
      rpId: "fair.example.org",
      userVerification: "discouraged",
    });
    expect(questionOf(0).challenge).toHaveLength(32);
    expect(credentials.get.mock.calls[0]![0].signal).toBe(signal);
    expect(onAgain).toHaveBeenCalledOnce();
    expect(cognito.askPasskey).toHaveBeenCalledWith(SUB);
    expect(questionOf(1)).toMatchObject({
      allowCredentials: [{ id: bytes(0, 1, 2) }],
      userVerification: "required",
    });
    expect(questionOf(1).allowCredentials).toHaveLength(1);
    expect(cognito.answerPasskey.mock.lastCall!.slice(0, 2)).toEqual([
      SUB,
      "once",
    ]);
    expect(cognito.getEmail).toHaveBeenCalledWith(TOKENS.accessToken);
    expect(knownPasskey()).toMatchObject({ user: "ada", email: EMAIL });
  });

  it("is signed in also when the address cannot be asked for", async () => {
    cognito.getEmail.mockRejectedValue(new AuthError("offline"));
    await open().signIn("", true);
    expect(cognito.answerPasskey).toHaveBeenCalledOnce();
    expect(knownPasskey()).toBeNull();
  });

  it("goes straight to the second question after a no to it, but only once", async () => {
    const passkeys = open();
    const onAgain = vi.fn();
    const signIn = () => passkeys.signIn("", true, undefined, onAgain);
    const no = new DOMException("", "NotAllowedError");
    credentials.get
      .mockResolvedValueOnce(chosen("AAEC"))
      .mockRejectedValueOnce(no);
    expect(await codeOf(signIn())).toBe("cancelled");
    expect(credentials.get).toHaveBeenCalledTimes(2);
    credentials.get.mockRejectedValueOnce(no);
    expect(await codeOf(signIn())).toBe("cancelled");
    expect(credentials.get).toHaveBeenCalledTimes(3);
    expect(questionOf(2).userVerification).toBe("required");
    expect(onAgain).toHaveBeenCalledOnce();
    // Perhaps it was the wrong one, so there is a choice again.
    await signIn();
    expect(credentials.get).toHaveBeenCalledTimes(5);
    expect(questionOf(3).userVerification).toBe("discouraged");
    // That is over now.
    await signIn();
    expect(credentials.get).toHaveBeenCalledTimes(7);
  });

  it("takes an address that was typed after all", async () => {
    const passkeys = open();
    credentials.get
      .mockResolvedValueOnce(chosen("AAEC"))
      .mockRejectedValueOnce(new DOMException("", "NotAllowedError"));
    expect(await codeOf(passkeys.signIn("", true))).toBe("cancelled");
    await passkeys.signIn(EMAIL, true);
    expect(cognito.askPasskey).toHaveBeenLastCalledWith(EMAIL);
    expect(questionOf(2).allowCredentials).toHaveLength(2);
    expect(cognito.getEmail).not.toHaveBeenCalled();
  });

  it("asks nobody when somebody chooses none", async () => {
    credentials.get.mockRejectedValue(new DOMException("", "NotAllowedError"));
    expect(await codeOf(open().signIn("", true))).toBe("cancelled");
    expect(cognito.askPasskey).not.toHaveBeenCalled();
  });

  it("refuses a passkey that does not say whose it is", async () => {
    credentials.get.mockResolvedValue({
      id: "AAEC",
      toJSON: () => ({ id: "AAEC", response: {} }),
    });
    expect(await codeOf(open().signIn("", true))).toBe("passkeyRefused");
    expect(cognito.askPasskey).not.toHaveBeenCalled();
  });

  it("refuses one that the account no longer has, and forgets nobody", async () => {
    rememberPasskey("ben", "");
    credentials.get.mockResolvedValue(chosen("gone"));
    expect(await codeOf(open().signIn("", true))).toBe("passkeyRefused");
    cognito.askPasskey.mockResolvedValue({
      session: "once",
      options: { challenge: "-_8", rpId: "localhost" },
    });
    expect(await codeOf(open().signIn("", true))).toBe("passkeyRefused");
    cognito.askPasskey.mockResolvedValue(null);
    expect(await codeOf(open().signIn("", true))).toBe("passkeyRefused");
    expect(credentials.get).toHaveBeenCalledTimes(3);
    expect(cognito.answerPasskey).not.toHaveBeenCalled();
  });
});

describe("what the browser says", () => {
  it.each<[string, AuthErrorCode]>([
    ["NotAllowedError", "cancelled"],
    ["AbortError", "cancelled"],
    ["InvalidStateError", "passkeyExists"],
    ["NotSupportedError", "passkeyUnsupported"],
    ["ConstraintError", "passkeyUnsupported"],
    ["SecurityError", "passkeyOff"],
    ["UnknownError", "unknown"],
  ])("%s is %s", async (name, code) => {
    const refusal = new DOMException("secret text", name);
    credentials.get.mockRejectedValue(refusal);
    credentials.create.mockRejectedValue(refusal);
    expect(await codeOf(open().signIn(EMAIL, true))).toBe(code);
    expect(cognito.answerPasskey).not.toHaveBeenCalled();
    const error: AuthError = await open()
      .add()
      .then(
        () => expect.fail(),
        (reason: AuthError) => reason,
      );
    expect(error).toMatchObject({ code, type: name, message: code });
    expect(cognito.addPasskey).not.toHaveBeenCalled();
  });

  it("takes no answer for a cancel", async () => {
    credentials.get.mockResolvedValue(null);
    credentials.create.mockResolvedValue(null);
    expect(await codeOf(open().signIn(EMAIL, true))).toBe("cancelled");
    expect(await codeOf(open().add())).toBe("cancelled");
  });
});

describe("adding", () => {
  it("sends what the browser made and remembers the address", async () => {
    await open().add();
    expect(cognito.startPasskey).toHaveBeenCalledWith(token);
    expect(cognito.getEmail).toHaveBeenCalledWith(token);
    expect(cognito.addPasskey).toHaveBeenCalledWith(token, {
      id: "phone",
      authenticatorAttachment: "platform",
      native: true,
    });
    expect(knownPasskey()).toEqual({
      user: "ada",
      email: EMAIL,
      passkeys: [{ id: "phone", isHere: true }],
    });
  });

  it.each([
    [11, false],
    [NaN, false],
    [11, true],
  ])(
    "wants the password %s minutes after the sign-in, asked already: %s",
    async (minutes, isSure) => {
      token = Number.isNaN(minutes) ? "opaque" : tokenAfter(minutes);
      const code = await codeOf(open().add(undefined, isSure));
      expect(code).toBe(isSure ? null : "passwordNeeded");
      expect(cognito.startPasskey).toHaveBeenCalledTimes(isSure ? 1 : 0);
    },
  );

  it("can be stopped", async () => {
    const { signal } = new AbortController();
    await open().add(signal);
    expect(credentials.create.mock.lastCall![0]).toMatchObject({ signal });
  });

  it("remembers nothing for somebody who has signed out meanwhile", async () => {
    cognito.addPasskey.mockImplementation(() => {
      state = { user: null, stays: true };
    });
    await open().add();
    expect(items.size).toBe(0);
  });

  it("remembers the address when this device has one already", async () => {
    const error = new DOMException("", "InvalidStateError");
    credentials.create.mockRejectedValue(error);
    // It may be a key that is only plugged in.
    expect(await codeOf(open().add())).toBe("passkeyExists");
    expect(items.size).toBe(0);
    state.stays = true;
    expect(await codeOf(open().add())).toBe("passkeyExists");
    expect(knownPasskey()).toMatchObject({ email: EMAIL, passkeys: [] });
  });

  it("remembers nothing when somebody cancels", async () => {
    const error = new DOMException("", "NotAllowedError");
    credentials.create.mockRejectedValue(error);
    await codeOf(open().add());
    expect(items.size).toBe(0);
  });

  it("asks nobody when there are too many", async () => {
    cognito.startPasskey.mockRejectedValue(new AuthError("passkeyLimit"));
    expect(await codeOf(open().add())).toBe("passkeyLimit");
    expect(credentials.create).not.toHaveBeenCalled();
  });

  it("lets the device forget what Cognito did not take", async () => {
    const signalUnknownCredential = vi.fn(async () => undefined);
    cognito.addPasskey.mockRejectedValue(new AuthError("passkeyExpired"));
    const passkeys = open({ signalUnknownCredential });
    expect(await codeOf(passkeys.add())).toBe("passkeyExpired");
    expect(signalUnknownCredential).toHaveBeenCalledWith({
      rpId: "localhost",
      credentialId: "phone",
    });
    expect(items.size).toBe(0);
  });

  it("keeps it on the device when the answer got lost", async () => {
    const signalUnknownCredential = vi.fn(async () => undefined);
    cognito.addPasskey.mockRejectedValue(new AuthError("offline"));
    const passkeys = open({ signalUnknownCredential });
    expect(await codeOf(passkeys.add())).toBe("offline");
    expect(signalUnknownCredential).not.toHaveBeenCalled();
  });
});

describe("the list", () => {
  it("names the one of this device only when that is known", async () => {
    const key = { ...PHONE, id: "key", addedAt: 0 };
    cognito.listPasskeys.mockResolvedValue([PHONE, key]);
    const shown = async () =>
      (await open().list()).map(({ id, isHere }) => [id, isHere]);
    expect(await shown()).toEqual([
      ["phone", false],
      ["key", false],
    ]);
    rememberPasskey("ada", EMAIL, { id: "phone", isHere: true });
    rememberPasskey("ada", EMAIL, { id: "key", isHere: false });
    expect(await shown()).toEqual([
      ["phone", true],
      ["key", false],
    ]);
    expect((await open().list())[0]).toEqual({ ...PHONE, isHere: true });
  });

  it("starts with the newest", async () => {
    const second = { ...PHONE, id: "second", addedAt: 2 };
    cognito.listPasskeys.mockResolvedValue([PHONE, second]);
    const ids = (await open().list()).map(({ id }) => id);
    expect(ids).toEqual(["second", "phone"]);
  });
});

describe("removing", () => {
  beforeEach(() =>
    rememberPasskey("ada", EMAIL, { id: "phone", isHere: true }),
  );

  it("forgets it everywhere", async () => {
    const signalUnknownCredential = vi.fn(async () => {
      throw new TypeError("no");
    });
    await open({ signalUnknownCredential }).remove(PHONE, true);
    expect(cognito.removePasskey).toHaveBeenCalledWith(token, "phone");
    expect(signalUnknownCredential).toHaveBeenCalledWith({
      rpId: "localhost",
      credentialId: "phone",
    });
    expect(knownPasskey()).toBeNull();
  });

  it("forgets the address of the account with its last passkey only", async () => {
    forgetPasskeys();
    rememberPasskey("ada", EMAIL);
    await open().remove(PHONE, false);
    expect(knownPasskey()?.email).toBe(EMAIL);
    state.user = "ben";
    await open().remove(PHONE, true);
    expect(knownPasskey()?.email).toBe(EMAIL);
    state.user = "ada";
    await open().remove(PHONE, true);
    expect(knownPasskey()).toBeNull();
  });

  it("does not mind that it is gone already", async () => {
    const gone = new AuthError("unknown", "ResourceNotFoundException");
    cognito.removePasskey.mockRejectedValue(gone);
    await open().remove(PHONE, true);
    expect(knownPasskey()).toBeNull();
  });

  it("forgets nothing when it fails", async () => {
    const signalUnknownCredential = vi.fn();
    cognito.removePasskey.mockRejectedValue(new AuthError("offline"));
    const passkeys = open({ signalUnknownCredential });
    expect(await codeOf(passkeys.remove(PHONE, true))).toBe("offline");
    expect(knownPasskey()).not.toBeNull();
    expect(signalUnknownCredential).not.toHaveBeenCalled();
  });
});

describe("the JSON of the browser", () => {
  it("is used where it exists", async () => {
    const api = {
      parseCreationOptionsFromJSON: vi.fn(() => "creation"),
      parseRequestOptionsFromJSON: vi.fn(() => "request"),
    };
    const passkeys = open(api as unknown as PasskeyApi);
    await passkeys.signIn(EMAIL, true);
    await passkeys.add();
    expect(api.parseRequestOptionsFromJSON).toHaveBeenCalledWith(request);
    expect(api.parseCreationOptionsFromJSON).toHaveBeenCalledWith(creation);
    expect(credentials.get).toHaveBeenCalledWith({ publicKey: "request" });
    expect(credentials.create).toHaveBeenCalledWith({ publicKey: "creation" });
  });

  it("is made by hand for older browsers, on the way in", async () => {
    const passkeys = open();
    await passkeys.signIn(EMAIL, true);
    expect(credentials.get).toHaveBeenCalledWith({
      publicKey: {
        ...request,
        challenge: bytes(251, 255),
        allowCredentials: [{ type: "public-key", id: bytes(0, 1, 2) }],
      },
    });
    cognito.startPasskey.mockResolvedValue({
      ...creation,
      challenge: "AAEC",
      user: { ...creation.user, id: "AQ" },
      excludeCredentials: [{ type: "public-key", id: "Ag" }],
    });
    await passkeys.add();
    expect(credentials.create).toHaveBeenCalledWith({
      publicKey: {
        ...creation,
        challenge: bytes(0, 1, 2),
        user: { ...creation.user, id: bytes(1) },
        excludeCredentials: [{ type: "public-key", id: bytes(2) }],
      },
    });
  });

  it("can do without a list of passkeys", async () => {
    const options = { challenge: "AAEC", rpId: "localhost" };
    cognito.askPasskey.mockResolvedValue({ session: "once", options });
    await open().signIn(EMAIL, true);
    expect(credentials.get).toHaveBeenCalledWith({
      publicKey: { ...options, challenge: bytes(0, 1, 2) },
    });
  });

  const older = {
    id: "-_8",
    rawId: bytes(251, 255).buffer,
    type: "public-key",
    getClientExtensionResults: () => ({}),
  };

  it("is made by hand for older browsers, on the way out", async () => {
    credentials.get.mockResolvedValue({
      ...older,
      authenticatorAttachment: "platform",
      response: {
        authenticatorData: bytes(1).buffer,
        clientDataJSON: bytes(2).buffer,
        signature: bytes(3).buffer,
        userHandle: null,
      },
    });
    await open().signIn(EMAIL, true);
    expect(cognito.answerPasskey).toHaveBeenCalledWith(EMAIL, "once", {
      id: "-_8",
      rawId: "-_8",
      type: "public-key",
      authenticatorAttachment: "platform",
      clientExtensionResults: {},
      response: {
        authenticatorData: "AQ",
        clientDataJSON: "Ag",
        signature: "Aw",
      },
    });
  });

  it("is made by hand when a password manager breaks it", async () => {
    state.stays = true;
    credentials.create.mockResolvedValue({
      ...older,
      authenticatorAttachment: null,
      toJSON: () => {
        throw new TypeError("Illegal invocation");
      },
      response: {
        attestationObject: bytes(1).buffer,
        clientDataJSON: bytes(2).buffer,
        getTransports: () => ["internal"],
      },
    });
    await open().add();
    const [, sent] = cognito.addPasskey.mock.calls[0]!;
    expect(JSON.parse(JSON.stringify(sent))).toEqual({
      id: "-_8",
      rawId: "-_8",
      type: "public-key",
      clientExtensionResults: {},
      response: {
        attestationObject: "AQ",
        clientDataJSON: "Ag",
        transports: ["internal"],
      },
    });
    expect(knownPasskey()?.passkeys).toEqual([{ id: "-_8", isHere: false }]);
  });
});

it("works with what the browser has", async () => {
  vi.stubGlobal("navigator", { credentials });
  vi.stubGlobal("PublicKeyCredential", {});
  await passkeysOf(session).signIn(EMAIL, true);
  expect(credentials.get).toHaveBeenCalledTimes(1);
  vi.stubGlobal("PublicKeyCredential", undefined);
  expect(await passkeysOf(session).list()).toHaveLength(1);
  await passkeysOf(session).remove(PHONE, true);
  expect(cognito.removePasskey).toHaveBeenCalledTimes(1);
});
