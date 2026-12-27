import type { Passkey } from "./cognito";
import { AuthError, type AuthErrorCode } from "./errors";
import {
  changeKnownEmail,
  forgetPasskey,
  forgetPasskeys,
  knownPasskey,
  rememberPasskey,
} from "./passkeyMemory";
import { claimsOf, type Session } from "./session";

type Options =
  | PublicKeyCredentialCreationOptionsJSON
  | PublicKeyCredentialRequestOptionsJSON;

/** `PublicKeyCredential` as far as browsers have it: Safari learned the first two in 18.4, Firefox lacks the third. */
export interface PasskeyApi {
  parseCreationOptionsFromJSON?: (
    options: PublicKeyCredentialCreationOptionsJSON,
  ) => PublicKeyCredentialCreationOptions;
  parseRequestOptionsFromJSON?: (
    options: PublicKeyCredentialRequestOptionsJSON,
  ) => PublicKeyCredentialRequestOptions;
  signalUnknownCredential?: (options: {
    rpId: string;
    credentialId: string;
  }) => Promise<void>;
}

export interface PasskeyPorts {
  session: Session;
  credentials: Pick<CredentialsContainer, "create" | "get">;
  api: PasskeyApi;
}

export interface Passkeys {
  /**
   * Without an email the passkey says whose it is, and `onAgain` is called before the browser asks for it once more.
   * `signal`: the person has gone another way, so nobody must be signed in any more.
   */
  signIn(
    email: string,
    stay: boolean,
    signal?: AbortSignal,
    onAgain?: () => void,
  ): Promise<void>;
  /** "passwordNeeded" after a sign-in that was a while ago, unless `isSure`: the password was just asked for. */
  add(signal?: AbortSignal, isSure?: boolean): Promise<void>;
  /** The newest first. */
  list(): Promise<(Passkey & { isHere: boolean })[]>;
  /** `isLast`: the account has no other one. */
  remove(passkey: Pick<Passkey, "id" | "rpId">, isLast: boolean): Promise<void>;
}

// ------------------------------------------------------------ for browsers without the JSON methods

function toBytes(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function toText(buffer: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

/** Everything that is bytes: the challenge, the id of the person, and the ids of passkeys. */
function decoded(options: Options): unknown {
  const ids = (list?: PublicKeyCredentialDescriptorJSON[]) =>
    list?.map((item) => ({ ...item, id: toBytes(item.id) }));
  return {
    ...options,
    challenge: toBytes(options.challenge),
    ...("user" in options
      ? {
          user: { ...options.user, id: toBytes(options.user.id) },
          excludeCredentials: ids(options.excludeCredentials),
        }
      : { allowCredentials: ids(options.allowCredentials) }),
  };
}

const PARTS = [
  "attestationObject",
  "authenticatorData",
  "clientDataJSON",
  "signature",
  "userHandle",
] as const;

function encoded(credential: PublicKeyCredential): PublicKeyCredentialJSON {
  const response = credential.response as Partial<
    Record<(typeof PARTS)[number], ArrayBuffer | null>
  > & { getTransports?: () => string[] };
  const parts = PARTS.flatMap((name) => {
    const part = response[name];
    return part ? [[name, toText(part)]] : [];
  });
  return {
    id: credential.id,
    rawId: toText(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment ?? undefined,
    clientExtensionResults: credential.getClientExtensionResults(),
    response: {
      ...Object.fromEntries(parts),
      transports: response.getTransports?.(),
    },
  };
}

function toJson(credential: PublicKeyCredential): PublicKeyCredentialJSON {
  try {
    return credential.toJSON();
  } catch {
    // Missing, or a password manager has put an object of its own in the place of the real one.
    return encoded(credential);
  }
}

// ---------------------------------------------------------------------------------------- errors

const CODES: Record<string, AuthErrorCode> = {
  // Also when the time is over or nothing fits: browsers do not tell, and have said something themselves.
  NotAllowedError: "cancelled",
  AbortError: "cancelled",
  InvalidStateError: "passkeyExists",
  NotSupportedError: "passkeyUnsupported",
  ConstraintError: "passkeyUnsupported",
  SecurityError: "passkeyOff",
};

/** The question of the browser, and what was answered. */
async function ask(
  question: Promise<Credential | null>,
): Promise<PublicKeyCredentialJSON> {
  let credential;
  try {
    credential = await question;
  } catch (error) {
    const { name } = error as DOMException;
    throw new AuthError(CODES[name] ?? "unknown", name);
  }
  if (!credential) throw new AuthError("cancelled");
  return toJson(credential as PublicKeyCredential);
}

/** What a refused address means here, where nobody has entered a password. */
const REFUSED: Partial<Record<AuthErrorCode, AuthErrorCode>> = {
  credentials: "passkeyRefused",
  // Without the code from the email there is no passkey yet. The password leads there.
  unconfirmed: "noPasskey",
};

const RECENT_MS = 10 * 60_000;
/** Who holds a device of somebody else for a moment must not get a key to the account. */
const isRecent = (accessToken: string) =>
  Date.now() - (claimsOf(accessToken).auth_time ?? 0) * 1000 < RECENT_MS;

/** So that nobody has to choose twice. Cognito also names passkeys that do not exist. */
function onlyWith(
  id: string,
  options: PublicKeyCredentialRequestOptionsJSON,
): PublicKeyCredentialRequestOptionsJSON {
  const allowCredentials = options.allowCredentials?.filter(
    (passkey) => passkey.id === id,
  );
  // It was removed on another device.
  if (!allowCredentials?.length) throw new AuthError("passkeyRefused");
  return { ...options, allowCredentials };
}

const isAuthError = (error: unknown, type: string) =>
  error instanceof AuthError && error.type === type;

const partOf = ({ id, authenticatorAttachment }: PublicKeyCredentialJSON) => ({
  id: id as string,
  // Otherwise it is on a phone that has read a QR code, or on a key.
  isHere: authenticatorAttachment === "platform",
});

/** Signing in with a passkey, and the list of them. Every rejection is an `AuthError`. */
export function createPasskeys({
  session,
  credentials,
  api,
}: PasskeyPorts): Passkeys {
  const me = () => session.getState().user;

  /** On a device that may belong to somebody else, a passkey of a phone or a key leaves no address behind. */
  function remember(
    user: string | null,
    email: string,
    passkey?: { id: string; isHere: boolean },
  ): void {
    const isMine = passkey?.isHere || session.getState().stays;
    if (isMine && me() === user) rememberPasskey(user, email, passkey);
  }

  /** Asks the password manager to delete it too. Not every browser can, and nobody waits for it. */
  function signalGone(rpId: string, credentialId: string): void {
    void api
      .signalUnknownCredential?.({ rpId, credentialId })
      .catch(() => undefined);
  }

  /** Chosen, but not signed in with yet: the browser did not ask again, or somebody said no. */
  let chosen: { id: string; user: string } | undefined;

  /**
   * Cognito asks for a passkey only when it knows whose. The passkey itself knows that, so without an address the
   * browser asks for any of them first. Nobody checks this answer: it opens nothing.
   */
  async function choose(signal?: AbortSignal) {
    const publicKey: PublicKeyCredentialRequestOptions = {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rpId: process.env.NEXT_PUBLIC_PASSKEY_DOMAIN,
      // The second question wants the face, the finger or the code anyway.
      userVerification: "discouraged",
    };
    const passkey = await ask(credentials.get({ publicKey, signal }));
    const { userHandle } = passkey.response as { userHandle?: string };
    if (!userHandle) throw new AuthError("passkeyRefused");
    return {
      id: passkey.id as string,
      user: new TextDecoder().decode(toBytes(userHandle)),
    };
  }

  async function signIn(
    email: string,
    stay: boolean,
    signal?: AbortSignal,
    onAgain?: () => void,
  ): Promise<void> {
    const address = email.trim().toLowerCase();
    let known = address;
    let used: PublicKeyCredentialJSON | undefined;
    await session.enter(
      async (cognito) => {
        // A browser may want a new tap for the second question. Then that one goes straight there, but only once.
        const again = chosen;
        chosen = undefined;
        const found = address ? undefined : (again ?? (await choose(signal)));
        const name = found?.user ?? address;
        const challenge = await cognito
          .askPasskey(name)
          .catch(({ code, type }: AuthError) => {
            throw new AuthError(REFUSED[code] ?? code, type);
          });
        if (!challenge) {
          if (found) throw new AuthError("passkeyRefused");
          // They were all removed on another device.
          if (knownPasskey()?.email === address) forgetPasskeys();
          throw new AuthError("noPasskey");
        }
        const options = found
          ? onlyWith(found.id, challenge.options)
          : challenge.options;
        if (found && !again) {
          chosen = found;
          onAgain?.();
        }
        const publicKey =
          api.parseRequestOptionsFromJSON?.(options) ??
          (decoded(options) as PublicKeyCredentialRequestOptions);
        used = await ask(credentials.get({ publicKey, signal }));
        const tokens = await cognito.answerPasskey(
          name,
          challenge.session,
          used,
        );
        // Next time one question is enough. Asked before anybody is signed in, or home would offer to add a passkey.
        if (found) {
          known = await cognito.getEmail(tokens.accessToken).catch(() => "");
        }
        return tokens;
      },
      stay,
      signal,
    );
    chosen = undefined;
    if (known) remember(me(), known, partOf(used));
  }

  async function add(signal?: AbortSignal, isSure = false): Promise<void> {
    await session.run(async (cognito, accessToken) => {
      if (!isSure && !isRecent(accessToken)) {
        throw new AuthError("passwordNeeded");
      }
      const user = me();
      const [options, email] = await Promise.all([
        cognito.startPasskey(accessToken),
        cognito.getEmail(accessToken),
      ]);
      const publicKey =
        api.parseCreationOptionsFromJSON?.(options) ??
        (decoded(options) as PublicKeyCredentialCreationOptions);
      let made: PublicKeyCredentialJSON;
      try {
        made = await ask(credentials.create({ publicKey, signal }));
      } catch (error) {
        if (isAuthError(error, "InvalidStateError")) {
          remember(user, email);
        }
        throw error;
      }
      const passkey = partOf(made);
      try {
        await cognito.addPasskey(accessToken, made);
      } catch (error) {
        // Without an answer it may have been stored.
        if ((error as AuthError).code !== "offline") {
          signalGone(options.rp.id!, passkey.id);
        }
        throw error;
      }
      remember(user, email, passkey);
    });
  }

  async function list() {
    const passkeys = await session.run((cognito, accessToken) =>
      cognito.listPasskeys(accessToken),
    );
    const known = knownPasskey()?.passkeys ?? [];
    return passkeys
      .map((passkey) => ({
        ...passkey,
        isHere: known.some(({ id, isHere }) => isHere && id === passkey.id),
      }))
      .sort((a, b) => b.addedAt - a.addedAt);
  }

  async function remove(
    { id, rpId }: Pick<Passkey, "id" | "rpId">,
    isLast: boolean,
  ) {
    try {
      await session.run((cognito, accessToken) =>
        cognito.removePasskey(accessToken, id),
      );
    } catch (error) {
      // Somebody was faster, on another device.
      if (!isAuthError(error, "ResourceNotFoundException")) throw error;
    }
    forgetPasskey(id);
    if (isLast) changeKnownEmail(me(), null);
    signalGone(rpId, id);
  }

  return { signIn, add, list, remove };
}

/** With what the browser has. One that knows no passkeys can still list and remove them. */
export const passkeysOf = (session: Session): Passkeys =>
  createPasskeys({
    session,
    credentials: navigator.credentials,
    api: (globalThis.PublicKeyCredential as PasskeyApi | undefined) ?? {},
  });
