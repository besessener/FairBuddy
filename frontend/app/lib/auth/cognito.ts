import { AuthError, type AuthErrorCode } from "./errors";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
  expiresInMs: number;
}

/** What Cognito wants to have signed, and the sign-in it belongs to. Works once. */
export interface PasskeyChallenge {
  session: string;
  options: PublicKeyCredentialRequestOptionsJSON;
}

export interface Passkey {
  id: string;
  /** Such as "iCloud Keychain". Cognito finds it out. */
  name: string;
  /** In milliseconds. */
  addedAt: number;
  /** The host name it belongs to. */
  rpId: string;
}

const TIMEOUT_MS = 10_000;
/** The answer to a password that this site has sent by email. */
const NEW_PASSWORD = "NEW_PASSWORD_REQUIRED";
/** The most that Cognito keeps for one person, and gives at once. */
export const MAX_PASSKEYS = 20;

const CODES: Record<string, AuthErrorCode> = {
  TooManyFailedAttemptsException: "locked",
  UserNotConfirmedException: "unconfirmed",
  UsernameExistsException: "emailTaken",
  AliasExistsException: "emailTaken",
  CodeMismatchException: "codeWrong",
  ExpiredCodeException: "codeExpired",
  InvalidPasswordException: "passwordWeak",
  LimitExceededException: "tooMany",
  TooManyRequestsException: "tooMany",
  CodeDeliveryFailureException: "mailFailed",
  WebAuthnChallengeNotFoundException: "passkeyExpired",
  WebAuthnCredentialNotSupportedException: "passkeyUnsupported",
  WebAuthnClientMismatchException: "passkeyOff",
  WebAuthnConfigurationMissingException: "passkeyOff",
  WebAuthnNotEnabledException: "passkeyOff",
  WebAuthnOriginNotAllowedException: "passkeyOff",
  WebAuthnRelyingPartyMismatchException: "passkeyOff",
};
/** Cognito uses one name for everything that is not allowed. */
const NOT_AUTHORIZED: Record<string, AuthErrorCode> = {
  InitiateAuth: "credentials",
  ChangePassword: "currentPassword",
  RespondToAuthChallenge: "passkeyRefused",
  // Nothing can be reset before the start password was used.
  ForgotPassword: "startPassword",
};
/** What our own check of a sign-up says, in the middle of a sentence of Cognito. */
const REFUSED: [text: RegExp, code: AuthErrorCode][] = [
  [/\bACCESS_INVITE\b/, "inviteNeeded"],
  [/\bACCESS_FULL\b/, "accountsFull"],
];
const SESSION_OVER = [
  "NotAuthorizedException",
  "RefreshTokenReuseException",
  "UserNotFoundException",
];

function codeOf(
  operation: string,
  type: string,
  message: string,
): AuthErrorCode {
  if (operation === "GetTokensFromRefreshToken") {
    return SESSION_OVER.includes(type)
      ? "sessionEnded"
      : (CODES[type] ?? "unknown");
  }
  if (type === "UserNotFoundException") return "credentials";
  if (type === "LimitExceededException" && operation.endsWith("Registration")) {
    return "passkeyLimit";
  }
  // The mails of the whole site are used up for today; the same type also means too many tries of one person.
  if (type === "LimitExceededException" && /email limit/i.test(message)) {
    return "mailFailed";
  }
  if (type === "UserLambdaValidationException") {
    return REFUSED.find(([text]) => text.test(message))?.[1] ?? "unknown";
  }
  if (type !== "NotAuthorizedException") return CODES[type] ?? "unknown";
  if (/attempts exceeded/i.test(message)) return "locked";
  if (/temporary password has expired/i.test(message)) return "startPassword";
  return NOT_AUTHORIZED[operation] ?? "sessionEnded";
}

/** The few operations of Cognito we need, straight over `fetch`. Every rejection is an `AuthError`. */
export function createCognito(
  authUrl: string,
  clientId: string,
  request: typeof fetch = (...args) => fetch(...args),
) {
  async function call(
    operation: string,
    body: object,
    keepalive = false,
  ): Promise<unknown> {
    let response: Response;
    let answer: unknown;
    try {
      response = await request(`${authUrl.replace(/\/$/, "")}/`, {
        method: "POST",
        headers: {
          "content-type": "application/x-amz-json-1.1",
          "x-amz-target": `AWSCognitoIdentityProviderService.${operation}`,
        },
        body: JSON.stringify(body),
        credentials: "omit",
        keepalive,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await response.text();
      answer = text ? JSON.parse(text) : {};
    } catch {
      throw new AuthError("offline");
    }
    if (response.ok) return answer;
    const { __type = "", message = "" } = answer as Record<string, string>;
    const type = __type.split("#").at(-1) ?? "";
    throw new AuthError(codeOf(operation, type, message), type);
  }

  async function tokens(operation: string, body: object): Promise<Tokens> {
    const answer = (await call(operation, body)) as {
      AuthenticationResult?: {
        AccessToken: string;
        RefreshToken: string;
        ExpiresIn: number;
      };
      ChallengeName?: string;
    };
    const result = answer.AuthenticationResult;
    if (!result) {
      const isNew = answer.ChallengeName === NEW_PASSWORD;
      throw new AuthError(isNew ? "newPassword" : "unknown"); // we never ask for the other challenges
    }
    return {
      accessToken: result.AccessToken,
      refreshToken: result.RefreshToken,
      expiresInMs: result.ExpiresIn * 1000,
    };
  }

  const withPassword = (email: string, password: string) => ({
    AuthFlow: "USER_PASSWORD_AUTH",
    ClientId: clientId,
    AuthParameters: { USERNAME: email, PASSWORD: password },
  });

  return {
    signIn: (email: string, password: string) =>
      tokens("InitiateAuth", withPassword(email, password)),
    /** The sign-in with the start password that `answerNewPassword` goes on with. */
    async askNewPassword(email: string, start: string): Promise<string> {
      const answer = await call("InitiateAuth", withPassword(email, start));
      return (answer as { Session: string }).Session;
    },
    answerNewPassword: (email: string, session: string, password: string) =>
      tokens("RespondToAuthChallenge", {
        ChallengeName: NEW_PASSWORD,
        ClientId: clientId,
        Session: session,
        ChallengeResponses: { USERNAME: email, NEW_PASSWORD: password },
      }),
    /** Null: this address has no passkey. For one without an account Cognito makes up a challenge. */
    async askPasskey(email: string): Promise<PasskeyChallenge | null> {
      const answer = (await call("InitiateAuth", {
        AuthFlow: "USER_AUTH",
        ClientId: clientId,
        AuthParameters: { USERNAME: email, PREFERRED_CHALLENGE: "WEB_AUTHN" },
      })) as {
        ChallengeName: string;
        ChallengeParameters: { CREDENTIAL_REQUEST_OPTIONS: string };
        Session: string;
      };
      if (answer.ChallengeName !== "WEB_AUTHN") return null;
      return {
        session: answer.Session,
        options: JSON.parse(
          answer.ChallengeParameters.CREDENTIAL_REQUEST_OPTIONS,
        ) as PublicKeyCredentialRequestOptionsJSON,
      };
    },
    answerPasskey: (
      email: string,
      session: string,
      credential: PublicKeyCredentialJSON,
    ) =>
      tokens("RespondToAuthChallenge", {
        ChallengeName: "WEB_AUTHN",
        ClientId: clientId,
        Session: session,
        ChallengeResponses: {
          USERNAME: email,
          CREDENTIAL: JSON.stringify(credential),
        },
      }),
    refresh: (refreshToken: string) =>
      tokens("GetTokensFromRefreshToken", {
        ClientId: clientId,
        RefreshToken: refreshToken,
      }),
    /** Whether the address can sign in without a code. */
    async signUp(
      email: string,
      password: string,
      invite?: string,
    ): Promise<boolean> {
      const answer = await call("SignUp", {
        ClientId: clientId,
        Username: email,
        Password: password,
        UserAttributes: [{ Name: "email", Value: email }],
        // Cognito hands it to our check and keeps nothing of it.
        ...(invite && { ClientMetadata: { invite } }),
      });
      return (answer as { UserConfirmed: boolean }).UserConfirmed;
    },
    confirm: (email: string, code: string) =>
      call("ConfirmSignUp", {
        ClientId: clientId,
        Username: email,
        ConfirmationCode: code,
      }),
    resend: (email: string) =>
      call("ResendConfirmationCode", { ClientId: clientId, Username: email }),
    forgot: (email: string) =>
      call("ForgotPassword", { ClientId: clientId, Username: email }),
    reset: (email: string, code: string, password: string) =>
      call("ConfirmForgotPassword", {
        ClientId: clientId,
        Username: email,
        ConfirmationCode: code,
        Password: password,
      }),
    changePassword: (accessToken: string, current: string, next: string) =>
      call("ChangePassword", {
        AccessToken: accessToken,
        PreviousPassword: current,
        ProposedPassword: next,
      }),
    async getEmail(accessToken: string): Promise<string> {
      const answer = await call("GetUser", { AccessToken: accessToken });
      const { UserAttributes } = answer as {
        UserAttributes: { Name: string; Value: string }[];
      };
      return UserAttributes.find(({ Name }) => Name === "email")?.Value ?? "";
    },
    changeEmail: (accessToken: string, email: string) =>
      call("UpdateUserAttributes", {
        AccessToken: accessToken,
        UserAttributes: [{ Name: "email", Value: email }],
      }),
    confirmEmail: (accessToken: string, code: string) =>
      call("VerifyUserAttribute", {
        AccessToken: accessToken,
        AttributeName: "email",
        Code: code,
      }),
    async startPasskey(
      accessToken: string,
    ): Promise<PublicKeyCredentialCreationOptionsJSON> {
      const answer = await call("StartWebAuthnRegistration", {
        AccessToken: accessToken,
      });
      return (
        answer as {
          CredentialCreationOptions: PublicKeyCredentialCreationOptionsJSON;
        }
      ).CredentialCreationOptions;
    },
    addPasskey: (accessToken: string, credential: PublicKeyCredentialJSON) =>
      call("CompleteWebAuthnRegistration", {
        AccessToken: accessToken,
        Credential: credential,
      }),
    async listPasskeys(accessToken: string): Promise<Passkey[]> {
      const answer = await call("ListWebAuthnCredentials", {
        AccessToken: accessToken,
        MaxResults: MAX_PASSKEYS,
      });
      const { Credentials } = answer as {
        Credentials: {
          CredentialId: string;
          FriendlyCredentialName: string;
          CreatedAt: number;
          RelyingPartyId: string;
        }[];
      };
      return Credentials.map((credential) => ({
        id: credential.CredentialId,
        name: credential.FriendlyCredentialName,
        addedAt: credential.CreatedAt * 1000,
        rpId: credential.RelyingPartyId,
      }));
    },
    removePasskey: (accessToken: string, id: string) =>
      call("DeleteWebAuthnCredential", {
        AccessToken: accessToken,
        CredentialId: id,
      }),
    /** Goes on when the page is closed. */
    revoke: (refreshToken: string) =>
      call("RevokeToken", { ClientId: clientId, Token: refreshToken }, true),
    signOutEverywhere: (accessToken: string) =>
      call("GlobalSignOut", { AccessToken: accessToken }),
  };
}

export type Cognito = ReturnType<typeof createCognito>;
