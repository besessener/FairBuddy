import { describe, expect, it, vi } from "vitest";

import { createCognito } from "./cognito";
import { AuthError, type AuthErrorCode } from "./errors";
import contract from "./cognito.contract.json";

const URL = "https://cognito-idp.eu-central-1.amazonaws.com";
const EMAIL = "ada@example.com";
const PASSWORD = "correct horse battery";
const TOKENS = {
  accessToken: "access",
  refreshToken: "refresh",
  expiresInMs: 1_800_000,
};

function answer(body: unknown, status = 200) {
  const text = body === "" ? "" : JSON.stringify(body);
  return vi.fn<typeof fetch>(async () => new Response(text, { status }));
}
const refusal = (type: string, message = "") =>
  answer({ __type: `com.amazonaws#${type}`, message }, 400);

type Client = ReturnType<typeof createCognito>;
const PASSKEY = "9wjjTTm8VPNMX_qSpP0MfP62FCndwRh4mH3e5QyaStU";
const requestOf = (name: string) =>
  contract.operations.find(({ operation }) => operation === name)!.request;
const ANSWER = requestOf("RespondToAuthChallenge").ChallengeResponses!
  .CREDENTIAL!;
const NEW_PASSKEY = requestOf("CompleteWebAuthnRegistration").Credential!;

/** What each operation of the contract is for, and what the app gets from its sample answer. */
const uses: Record<string, [(client: Client) => Promise<unknown>, unknown]> = {
  InitiateAuth: [(client) => client.signIn(EMAIL, PASSWORD), TOKENS],
  "InitiateAuth with a start password": [
    (client) => client.askNewPassword(EMAIL, PASSWORD),
    "session-of-this-sign-in",
  ],
  "InitiateAuth with a passkey": [
    (client) => client.askPasskey(EMAIL),
    {
      session: "session-of-this-sign-in",
      options: {
        challenge: "0Q7aZF8rnktn5yMzSPr9aw",
        timeout: 180_000,
        rpId: "localhost",
        allowCredentials: [
          { type: "public-key", id: PASSKEY, transports: ["internal"] },
        ],
        userVerification: "required",
      },
    },
  ],
  "InitiateAuth without a passkey": [
    (client) => client.askPasskey(EMAIL),
    null,
  ],
  RespondToAuthChallenge: [
    (client) =>
      client.answerPasskey(
        EMAIL,
        "session-of-this-sign-in",
        JSON.parse(ANSWER),
      ),
    TOKENS,
  ],
  "RespondToAuthChallenge with a new password": [
    (client) =>
      client.answerNewPassword(EMAIL, "session-of-this-sign-in", PASSWORD),
    TOKENS,
  ],
  GetTokensFromRefreshToken: [(client) => client.refresh("refresh"), TOKENS],
  SignUp: [(client) => client.signUp(EMAIL, PASSWORD), false],
  "SignUp with an invite": [
    (client) => client.signUp(EMAIL, PASSWORD, "AAAAAAAAAAAAAAAAAAAAAA"),
    false,
  ],
  ConfirmSignUp: [(client) => client.confirm(EMAIL, "123456"), {}],
  ResendConfirmationCode: [(client) => client.resend(EMAIL), {}],
  ForgotPassword: [(client) => client.forgot(EMAIL), {}],
  ConfirmForgotPassword: [
    (client) => client.reset(EMAIL, "123456", PASSWORD),
    {},
  ],
  ChangePassword: [
    (client) => client.changePassword("access", "old horse battery", PASSWORD),
    {},
  ],
  GetUser: [(client) => client.getEmail("access"), EMAIL],
  UpdateUserAttributes: [(client) => client.changeEmail("access", EMAIL), {}],
  VerifyUserAttribute: [
    (client) => client.confirmEmail("access", "123456"),
    {},
  ],
  RevokeToken: [(client) => client.revoke("refresh"), {}],
  GlobalSignOut: [(client) => client.signOutEverywhere("access"), {}],
  StartWebAuthnRegistration: [
    (client) => client.startPasskey("access"),
    expect.objectContaining({
      challenge: "rFd5034fcydxO1N_9VOaRA",
      rp: { id: "localhost", name: "localhost" },
    }),
  ],
  CompleteWebAuthnRegistration: [
    (client) => client.addPasskey("access", NEW_PASSKEY),
    {},
  ],
  ListWebAuthnCredentials: [
    (client) => client.listPasskeys("access"),
    [
      {
        id: PASSKEY,
        name: "Device-bound Passkey",
        addedAt: 1_798_229_402_619,
        rpId: "localhost",
      },
    ],
  ],
  DeleteWebAuthnCredential: [
    (client) => client.removePasskey("access", PASSKEY),
    {},
  ],
};

/** An operation with several answers has a name for each. */
const operations = contract.operations.map((each) => ({
  ...each,
  name: each.name ?? each.operation,
}));

describe("the contract with Cognito", () => {
  it("covers every operation", () => {
    const names = operations.map(({ name }) => name);
    expect(names.sort()).toEqual(Object.keys(uses).sort());
  });

  it.each(operations)(
    "$name",
    async ({ name, operation, request, response }) => {
      const fetch = answer(response);
      const [use, result] = uses[name]!;
      const client = createCognito(URL, "client", fetch);
      expect(await use(client)).toEqual(result);
      expect(fetch).toHaveBeenCalledTimes(1);
      const [url, init] = fetch.mock.calls[0]!;
      expect(url).toBe(`${URL}/`);
      expect(init).toMatchObject({
        method: "POST",
        credentials: "omit",
        keepalive: operation === "RevokeToken",
        headers: {
          "content-type": "application/x-amz-json-1.1",
          "x-amz-target": `AWSCognitoIdentityProviderService.${operation}`,
        },
      });
      expect(JSON.parse(String(init?.body))).toEqual(request);
    },
  );
});

describe("errors", () => {
  const codeOf = async (
    run: (client: Client) => Promise<unknown>,
    fetch: typeof globalThis.fetch,
  ) => {
    const error = await run(createCognito(URL, "client", fetch)).catch(
      (reason: unknown) => reason,
    );
    expect(error).toBeInstanceOf(AuthError);
    return (error as AuthError).code;
  };
  const signIn = (client: Client) => client.signIn(EMAIL, PASSWORD);
  const refresh = (client: Client) => client.refresh("refresh");

  it.each<[string, AuthErrorCode]>([
    ["NotAuthorizedException", "credentials"],
    ["UserNotFoundException", "credentials"],
    ["TooManyFailedAttemptsException", "locked"],
    ["UserNotConfirmedException", "unconfirmed"],
    ["UsernameExistsException", "emailTaken"],
    ["AliasExistsException", "emailTaken"],
    ["CodeMismatchException", "codeWrong"],
    ["ExpiredCodeException", "codeExpired"],
    ["InvalidPasswordException", "passwordWeak"],
    ["LimitExceededException", "tooMany"],
    ["TooManyRequestsException", "tooMany"],
    ["CodeDeliveryFailureException", "mailFailed"],
    ["InternalErrorException", "unknown"],
  ])("%s is %s", async (type, code) => {
    expect(await codeOf(signIn, refusal(type))).toBe(code);
  });

  it("tells too many tries from a wrong password by the text", async () => {
    const type = "NotAuthorizedException";
    const locked = refusal(type, "Password attempts exceeded");
    expect(await codeOf(signIn, locked)).toBe("locked");
  });

  it("tells the empty mail quota of the site from too many tries", async () => {
    const type = "LimitExceededException";
    const signUp = (client: Client) => client.signUp(EMAIL, PASSWORD);
    const quota =
      "Exceeded daily email limit for the operation or the account.";
    expect(await codeOf(signUp, refusal(type, quota))).toBe("mailFailed");
    const tries = "Attempt limit exceeded, please try after some time.";
    expect(await codeOf(signUp, refusal(type, tries))).toBe("tooMany");
  });

  it("means the current password when changing it", async () => {
    const change = (client: Client) => client.changePassword("a", "b", "c");
    const fetch = refusal("NotAuthorizedException");
    expect(await codeOf(change, fetch)).toBe("currentPassword");
  });

  it("means the passkey when that is refused", async () => {
    const answerPasskey = (client: Client) =>
      client.answerPasskey(EMAIL, "session", {});
    const fetch = refusal(
      "NotAuthorizedException",
      "Invalid session for the user, session can only be used once.",
    );
    expect(await codeOf(answerPasskey, fetch)).toBe("passkeyRefused");
  });

  it.each<[string, AuthErrorCode]>([
    ["WebAuthnChallengeNotFoundException", "passkeyExpired"],
    ["WebAuthnCredentialNotSupportedException", "passkeyUnsupported"],
    ["WebAuthnClientMismatchException", "passkeyOff"],
    ["WebAuthnConfigurationMissingException", "passkeyOff"],
    ["WebAuthnNotEnabledException", "passkeyOff"],
    ["WebAuthnOriginNotAllowedException", "passkeyOff"],
    ["WebAuthnRelyingPartyMismatchException", "passkeyOff"],
    ["LimitExceededException", "passkeyLimit"],
    ["TooManyRequestsException", "tooMany"],
    ["NotAuthorizedException", "sessionEnded"],
  ])("%s is %s when adding a passkey", async (type, code) => {
    const start = (client: Client) => client.startPasskey("a");
    const add = (client: Client) => client.addPasskey("a", {});
    expect(await codeOf(start, refusal(type))).toBe(code);
    expect(await codeOf(add, refusal(type))).toBe(code);
  });

  it("means the session everywhere else", async () => {
    const fetch = refusal("NotAuthorizedException");
    expect(await codeOf((client) => client.getEmail("a"), fetch)).toBe(
      "sessionEnded",
    );
  });

  it.each([
    "NotAuthorizedException",
    "RefreshTokenReuseException",
    "UserNotFoundException",
  ])("%s ends the session on refresh", async (type) => {
    expect(await codeOf(refresh, refusal(type))).toBe("sessionEnded");
  });

  it("does not end the session for other reasons", async () => {
    expect(await codeOf(refresh, refusal("TooManyRequestsException"))).toBe(
      "tooMany",
    );
    expect(await codeOf(refresh, refusal("Something"))).toBe("unknown");
    expect(await codeOf(refresh, answer({}, 500))).toBe("unknown");
  });

  it("is offline without an answer, or with one that is not from Cognito", async () => {
    const down = async () => Promise.reject(new TypeError("failed"));
    expect(await codeOf(signIn, down)).toBe("offline");
    const hotel = async () => new Response("<html>Welcome</html>");
    expect(await codeOf(signIn, hotel)).toBe("offline");
  });

  it.each<[string, AuthErrorCode]>([
    ["PreSignUp failed with error ACCESS_INVITE.", "inviteNeeded"],
    ["PreSignUp failed with error ACCESS_FULL.", "accountsFull"],
    ["PreSignUp failed with error Task timed out.", "unknown"],
  ])("tells why there is no account: %s", async (message, code) => {
    const signUp = (client: Client) => client.signUp(EMAIL, PASSWORD);
    const fetch = refusal("UserLambdaValidationException", message);
    expect(await codeOf(signUp, fetch)).toBe(code);
  });

  it("helps whoever still has the password from our email", async () => {
    const type = "NotAuthorizedException";
    const expired =
      "Temporary password has expired and must be reset by an administrator.";
    expect(await codeOf(signIn, refusal(type, expired))).toBe("startPassword");
    const unused = "User password cannot be reset in the current state.";
    const forgot = (client: Client) => client.forgot(EMAIL);
    expect(await codeOf(forgot, refusal(type, unused))).toBe("startPassword");
  });

  it("wants a new password in the place of that one", async () => {
    const challenge = answer({ ChallengeName: "NEW_PASSWORD_REQUIRED" });
    expect(await codeOf(signIn, challenge)).toBe("newPassword");
  });

  it("does not know other challenges", async () => {
    const challenge = answer({ ChallengeName: "SMS_MFA" });
    expect(await codeOf(signIn, challenge)).toBe("unknown");
  });

  it("keeps the name of the error but never its text", async () => {
    const fetch = refusal("InvalidParameterException", "User ada is confirmed");
    const error = (await createCognito(URL, "client", fetch)
      .resend(EMAIL)
      .catch((reason: unknown) => reason)) as AuthError;
    expect(error).toMatchObject({
      name: "AuthError",
      type: "InvalidParameterException",
      message: "unknown",
    });
  });
});

it("gives up after ten seconds", async () => {
  const timeout = vi.spyOn(AbortSignal, "timeout");
  await createCognito(URL, "client", answer({})).resend(EMAIL);
  expect(timeout).toHaveBeenCalledWith(10_000);
  timeout.mockRestore();
});

it("accepts an answer without a body, and an address that ends in a slash", async () => {
  const fetch = answer("");
  expect(
    await createCognito(`${URL}/`, "client", fetch).signOutEverywhere("a"),
  ).toEqual({});
  expect(fetch.mock.calls[0]?.[0]).toBe(`${URL}/`);
});

it("has no email when Cognito does not tell one", async () => {
  const fetch = answer({ UserAttributes: [] });
  expect(await createCognito(URL, "client", fetch).getEmail("a")).toBe("");
});

it("uses the browser's own fetch", async () => {
  const fetch = answer({});
  vi.stubGlobal("fetch", fetch);
  await createCognito(URL, "client").resend(EMAIL);
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});
