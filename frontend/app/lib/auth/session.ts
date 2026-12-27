import { exclusiveIn, openChannel } from "../data/tabs";
import { getPrefs } from "../prefs";
import type { Cognito, Tokens } from "./cognito";
import { AuthError } from "./errors";

export interface SessionState {
  status: "loading" | "signed-out" | "signed-in";
  /** My own `sub`. Null while signed in: this device was offline since the start, so nobody has checked. */
  user: string | null;
  /**
   * Signed out by the server or, without "Stay signed in", by a reload, and not by the person: the login page says so.
   */
  ended: boolean | "reload";
  /** "Stay signed in" is on, so data may be kept on this device too. */
  stays: boolean;
}

export interface Session {
  subscribe(listener: () => void): () => void;
  getState(): SessionState;
  /** A token with more than a minute left, or a new one. */
  getAccessToken(force?: boolean): Promise<string>;
  signIn(email: string, password: string, stay: boolean): Promise<void>;
  /** `invite`: the code of one, without which the site may refuse. */
  signUp(
    email: string,
    password: string,
    stay: boolean,
    invite?: string,
  ): Promise<"confirm" | "signed-in">;
  /** "password-needed": after a reload, or in the flow for a forgotten password. */
  confirm(
    email: string,
    code: string,
  ): Promise<"signed-in" | "password-needed">;
  resend(email: string): Promise<void>;
  /** "confirm": the address was never confirmed. Then `confirm`, and `forgot` again. */
  forgot(email: string): Promise<"reset" | "confirm">;
  /** False, here and below: the password is new, but other sessions or their notifications may go on. */
  reset(email: string, code: string, password: string): Promise<boolean>;
  changePassword(current: string, next: string): Promise<boolean>;
  /**
   * Signs in with the tokens that `ask` gets. For passkeys, whose code is loaded only when somebody uses them.
   * "cancelled" when `signal` was aborted, or somebody has signed in or out, before they came.
   */
  enter(
    ask: (cognito: Cognito) => Promise<Tokens>,
    stay: boolean,
    signal?: AbortSignal,
  ): Promise<void>;
  /** Signs the same person in anew. `alone` ends all other sessions first. */
  renew(password: string, alone?: boolean): Promise<void>;
  /** Does what needs somebody signed in and has no method here. */
  run<R>(
    call: (cognito: Cognito, accessToken: string) => Promise<R>,
  ): Promise<R>;
  getEmail(): Promise<string>;
  changeEmail(email: string): Promise<void>;
  confirmEmail(code: string): Promise<void>;
  signOut(everywhere?: boolean): Promise<void>;
  /** The person has signed out, here or in another tab: what is stored has to go. */
  onSignOut(listener: () => void): () => void;
}

export const SESSION_KEY = "fairbuddy.session";
/** In the storage of the tab while somebody is signed in for this visit only. */
const VISIT_KEY = "fairbuddy.visit";
const SPARE_MS = 60_000;

export interface SessionPorts {
  cognito: Cognito;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  /** Survives a reload, but not closing the tab. */
  tab: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  now(): number;
  /** One refresh at a time in all tabs. */
  exclusive<R>(run: () => Promise<R>): Promise<R>;
  /** Tells the other tabs about a sign-out, and calls back when one of them tells us. */
  channel: { post(): void; listen(listener: () => void): void };
  /** The last choice of "Stay signed in". */
  stays(): boolean;
  /**
   * Ends the notifications on all devices. Cognito knows nothing of them, so a lost phone would go on showing them.
   */
  removePushes(accessToken: string): Promise<void>;
}

interface Held extends Tokens {
  user: string | null;
  expiresAt: number;
}

interface Claims {
  sub?: string;
  /** When somebody has proved who they are, in seconds. A refresh keeps it. */
  auth_time?: number;
}

export function claimsOf(accessToken: string): Claims {
  try {
    const payload = accessToken.split(".")[1] ?? "";
    const json = atob(payload.replaceAll("-", "+").replaceAll("_", "/"));
    return (JSON.parse(json) as Claims | null) ?? {};
  } catch {
    return {};
  }
}

const clean = (email: string) => email.trim().toLowerCase();
const succeeds = (work: Promise<unknown>) =>
  work.then(
    () => true,
    () => false,
  );

export function createSession(ports: SessionPorts): Session {
  const { cognito, storage, tab, channel } = ports;
  const listeners = new Set<() => void>();
  const signOutListeners = new Set<() => void>();
  let held: Partial<Held> = {};
  /** The refresh token is in the storage, so the storage decides. */
  let isStored = false;
  let refreshing: Promise<string> | null = null;
  /** In memory only: to sign in after the code without asking for the password again. */
  let waiting: { email: string; password: string; stay: boolean } | null = null;
  let hasReset: { email: string; password: string } | null = null;
  /** Rises when somebody signs in or out, so that a refresh that was under way does not bring the old session back. */
  let turn = 0;

  // ------------------------------------------------------------------ state

  function readStored(): string | null {
    try {
      const { v, refreshToken } = JSON.parse(
        storage.getItem(SESSION_KEY) ?? "{}",
      ) as { v?: number; refreshToken?: unknown };
      return v === 1 && typeof refreshToken === "string" ? refreshToken : null;
    } catch {
      return null;
    }
  }

  function writeStored(refreshToken: string | null): void {
    try {
      if (refreshToken === null) storage.removeItem(SESSION_KEY);
      else {
        const value = JSON.stringify({ v: 1, refreshToken });
        storage.setItem(SESSION_KEY, value);
      }
      isStored = refreshToken !== null;
    } catch {
      isStored = false; // blocked: the session lasts until the tab is closed
    }
  }

  function wasVisiting(): boolean {
    try {
      return tab.getItem(VISIT_KEY) !== null;
    } catch {
      return false;
    }
  }

  function markVisit(isVisiting: boolean): void {
    try {
      if (isVisiting) tab.setItem(VISIT_KEY, "1");
      else tab.removeItem(VISIT_KEY);
    } catch {
      // Blocked: then nobody hears why the session is gone.
    }
  }

  const stored = readStored();
  isStored = stored !== null;
  if (stored) held = { refreshToken: stored };
  let state: SessionState = {
    status: stored ? "signed-in" : "signed-out",
    user: null,
    ended: !stored && wasVisiting() && "reload",
    stays: isStored,
  };

  function show(next: Omit<SessionState, "stays">): void {
    const isSame =
      next.status === state.status &&
      next.user === state.user &&
      next.ended === state.ended &&
      isStored === state.stays;
    if (isSame) return;
    state = { ...next, stays: isStored };
    listeners.forEach((listener) => listener());
  }

  function adopt(tokens: Tokens, stay: boolean): string {
    const user = claimsOf(tokens.accessToken).sub ?? null;
    held = { ...tokens, user, expiresAt: ports.now() + tokens.expiresInMs };
    if (stay || isStored) writeStored(stay ? tokens.refreshToken : null);
    markVisit(!isStored);
    waiting = null;
    turn += 1;
    show({ status: "signed-in", user, ended: false });
    return tokens.accessToken;
  }

  /** The state is the same after a new sign-in, but what this device has registered belongs to the old one. */
  function adoptAgain(tokens: Tokens, stay: boolean): void {
    adopt(tokens, stay);
    listeners.forEach((listener) => listener());
  }

  function clear(ended: boolean): void {
    held = {};
    turn += 1;
    if (isStored) writeStored(null);
    markVisit(false);
    show({ status: "signed-out", user: null, ended });
  }

  // ---------------------------------------------------------------- refresh

  async function refreshOnce(): Promise<string> {
    let token = isStored ? readStored() : (held.refreshToken ?? null);
    for (let isLast = false; token; isLast = true) {
      try {
        const before = turn;
        const tokens = await cognito.refresh(token);
        if (turn === before) return adopt(tokens, isStored);
        void cognito.revoke(tokens.refreshToken).catch(() => undefined);
        if (held.accessToken) return held.accessToken;
        throw new AuthError("sessionEnded");
      } catch (error) {
        if (!held.refreshToken) throw error; // signed out in the meantime
        const isOver =
          error instanceof AuthError && error.code === "sessionEnded";
        if (!isOver) throw error;
        // Another tab may have been faster.
        const next: string | null = isStored ? readStored() : null;
        token = isLast || next === token ? null : next;
      }
    }
    clear(true);
    throw new AuthError("sessionEnded");
  }

  function refresh(): Promise<string> {
    refreshing ??= ports.exclusive(refreshOnce).finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  function getAccessToken(force = false): Promise<string> {
    const { accessToken, expiresAt = 0 } = held;
    const isFresh = expiresAt - ports.now() > SPARE_MS;
    if (accessToken && isFresh && !force) return Promise.resolve(accessToken);
    return refresh();
  }

  // ---------------------------------------------------------------- sign-in

  async function signIn(
    email: string,
    password: string,
    stay: boolean,
  ): Promise<void> {
    const address = clean(email);
    try {
      adopt(await cognito.signIn(address, password), stay);
    } catch (error) {
      if (error instanceof AuthError && error.code === "unconfirmed") {
        // The first code may have expired by now.
        waiting = { email: address, password, stay };
        await cognito.resend(address);
      }
      throw error;
    }
  }

  async function signUp(
    email: string,
    password: string,
    stay: boolean,
    invite?: string,
  ): Promise<"confirm" | "signed-in"> {
    const address = clean(email);
    try {
      const isConfirmed = await cognito.signUp(address, password, invite);
      waiting = { email: address, password, stay };
      if (!isConfirmed) return "confirm";
    } catch (error) {
      const isTaken = error instanceof AuthError && error.code === "emailTaken";
      if (!isTaken) throw error;
      return enterTaken(address, password, stay, error);
    }
    await signIn(address, password, stay);
    return "signed-in";
  }

  /** Somebody signs up twice: with the same password that is simply a sign-in. */
  async function enterTaken(
    email: string,
    password: string,
    stay: boolean,
    taken: AuthError,
  ): Promise<"confirm" | "signed-in"> {
    try {
      await signIn(email, password, stay);
      return "signed-in";
    } catch (error) {
      const { code } = error as AuthError;
      if (code === "unconfirmed") return "confirm";
      throw code === "credentials" ? taken : error;
    }
  }

  async function confirm(
    email: string,
    code: string,
  ): Promise<"signed-in" | "password-needed"> {
    const address = clean(email);
    try {
      await cognito.confirm(address, code.trim());
    } catch (error) {
      // Already confirmed, for example when the answer to the first try got lost.
      const isDone =
        error instanceof AuthError && error.type === "NotAuthorizedException";
      if (!isDone) throw error;
    }
    if (waiting?.email !== address) return "password-needed";
    const { password, stay } = waiting;
    try {
      await signIn(address, password, stay);
      return "signed-in";
    } catch (error) {
      if ((error as AuthError).code !== "credentials") throw error;
      waiting = null;
      return "password-needed";
    }
  }

  async function forgot(email: string): Promise<"reset" | "confirm"> {
    const address = clean(email);
    waiting = null;
    hasReset = null;
    try {
      await cognito.forgot(address);
      return "reset";
    } catch (error) {
      // Cognito's way to say that the address was never confirmed.
      const isUnconfirmed =
        error instanceof AuthError &&
        error.type === "InvalidParameterException";
      if (!isUnconfirmed) throw error;
    }
    await cognito.resend(address);
    return "confirm";
  }

  /** The notifications first, so that a failure is not mistaken for success. */
  async function endEverywhere(accessToken: string): Promise<void> {
    await ports.removePushes(accessToken);
    await cognito.signOutEverywhere(accessToken);
  }

  /** Ends all sessions that were made with the old password and starts a new one. False when some may go on. */
  async function startAgain(
    email: string,
    password: string,
    stay: boolean,
  ): Promise<boolean> {
    const { accessToken } = await cognito.signIn(email, password);
    const end = () => cognito.signOutEverywhere(accessToken);
    // The password is new already, so nothing of this may stop it.
    const isQuiet = await succeeds(ports.removePushes(accessToken));
    const isAlone = await succeeds(end().catch(end));
    adoptAgain(await cognito.signIn(email, password), stay);
    return isQuiet && isAlone;
  }

  async function reset(
    email: string,
    code: string,
    password: string,
  ): Promise<boolean> {
    const address = clean(email);
    // The code works once. If only the sign-in failed, a second try goes straight there.
    const isDone =
      hasReset?.email === address && hasReset.password === password;
    if (!isDone) await cognito.reset(address, code.trim(), password);
    hasReset = { email: address, password };
    const isAlone = await startAgain(address, password, ports.stays());
    hasReset = null;
    return isAlone;
  }

  async function changePassword(
    current: string,
    next: string,
  ): Promise<boolean> {
    const accessToken = await getAccessToken();
    const email = await cognito.getEmail(accessToken);
    await cognito.changePassword(accessToken, current, next);
    // The password is changed by now. If this fails, at worst this device has to sign in again.
    return startAgain(email, next, isStored).catch(() => false);
  }

  async function enter(
    ask: (cognito: Cognito) => Promise<Tokens>,
    stay: boolean,
    signal?: AbortSignal,
  ): Promise<void> {
    const before = turn;
    const tokens = await ask(cognito);
    if (signal?.aborted || turn !== before) {
      void cognito.revoke(tokens.refreshToken).catch(() => undefined);
      throw new AuthError("cancelled");
    }
    adopt(tokens, stay);
  }

  async function renew(password: string, alone = false): Promise<void> {
    const accessToken = await getAccessToken();
    const email = await cognito.getEmail(accessToken);
    if (alone) await endEverywhere(accessToken);
    try {
      adoptAgain(await cognito.signIn(email, password), isStored);
    } catch (error) {
      // Nobody has typed an address here.
      const isWrong =
        error instanceof AuthError && error.code === "credentials";
      throw isWrong ? new AuthError("currentPassword", error.type) : error;
    }
  }

  // --------------------------------------------------------------- sign-out

  function leave(): void {
    clear(false);
    signOutListeners.forEach((listener) => listener());
  }

  async function signOut(everywhere = false): Promise<void> {
    // First, so that a failure is not mistaken for success.
    if (everywhere) await endEverywhere(await getAccessToken());
    // Another tab may have a newer one by now.
    const refreshToken = isStored ? readStored() : held.refreshToken;
    leave();
    channel.post();
    // Nobody waits for this: without a connection it would take long, and everything is gone here already.
    if (refreshToken) void cognito.revoke(refreshToken).catch(() => undefined);
  }

  channel.listen(leave);

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getState: () => state,
    getAccessToken,
    signIn,
    signUp,
    confirm,
    resend: async (email) => void (await cognito.resend(clean(email))),
    forgot,
    reset,
    changePassword,
    enter,
    renew,
    run: async (call) => call(cognito, await getAccessToken()),
    getEmail: async () => cognito.getEmail(await getAccessToken()),
    changeEmail: async (email) =>
      void (await cognito.changeEmail(await getAccessToken(), clean(email))),
    confirmEmail: async (code) =>
      void (await cognito.confirmEmail(await getAccessToken(), code.trim())),
    signOut,
    onSignOut(listener) {
      signOutListeners.add(listener);
      return () => void signOutListeners.delete(listener);
    },
  };
}

const AUTH_URL = process.env.NEXT_PUBLIC_AUTH_URL;
const CLIENT_ID = process.env.NEXT_PUBLIC_USER_POOL_CLIENT_ID ?? "";
const API_URL = process.env.NEXT_PUBLIC_API_URL;

/** Loaded with the first request, because a trial never makes one. */
function lazyCognito(authUrl: string, clientId: string): Cognito {
  const load = () =>
    import("./cognito").then(
      ({ createCognito }) => createCognito(authUrl, clientId),
      () => {
        throw new AuthError("offline");
      },
    );
  return new Proxy({} as Cognito, {
    get:
      (_, name: keyof Cognito) =>
      async (...args: never[]) =>
        ((await load())[name] as (...all: never[]) => Promise<unknown>)(
          ...args,
        ),
  });
}

function browserSession(authUrl: string, clientId: string): Session {
  const channel = openChannel("fairbuddy.auth");
  return createSession({
    cognito: lazyCognito(authUrl, clientId),
    // Reading the property itself can throw when storage is blocked.
    storage: {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
      removeItem: (key) => localStorage.removeItem(key),
    },
    tab: {
      getItem: (key) => sessionStorage.getItem(key),
      setItem: (key, value) => sessionStorage.setItem(key, value),
      removeItem: (key) => sessionStorage.removeItem(key),
    },
    now: () => Date.now(),
    exclusive: exclusiveIn("fairbuddy.refresh"),
    channel: {
      post: () => channel.post({ type: "signed-out" }),
      listen: (listener) =>
        void channel.listen((type) => {
          if (type === "signed-out") listener();
        }),
    },
    stays: () => getPrefs().stay,
    // Loaded only for this: most people never sign out everywhere.
    removePushes: async (accessToken) =>
      (await import("../push")).removePushes(accessToken),
  });
}

const LOADING: SessionState = {
  status: "loading",
  user: null,
  ended: false,
  stays: false,
};

/** While a page is prerendered nobody is signed in or out. */
function serverSession(session: Session): Session {
  return { ...session, getState: () => LOADING };
}

/** Null in a build without sign-in: then there is only the trial. */
export const session: Session | null =
  !AUTH_URL || !API_URL
    ? null
    : typeof window === "undefined"
      ? serverSession(browserSession(AUTH_URL, CLIENT_ID))
      : browserSession(AUTH_URL, CLIENT_ID);
