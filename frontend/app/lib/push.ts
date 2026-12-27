import { claimsOf, type Session } from "./auth/session";
import { withBasePath } from "./basePath";
import { createHttpApi } from "./data/http";
import { ApiError, isTransient } from "./data/retry";
import { exclusiveIn } from "./data/tabs";
import { currentLanguage } from "./prefs";
import { readMark, writeMark } from "./pushMemory";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";
const KEY = process.env.NEXT_PUBLIC_PUSH_KEY;

const exclusive = exclusiveIn("fairbuddy.push");

/** Not the client of the app: this also runs while that one opens or closes the data of an account. */
const apiWith = (getToken: (refused?: string) => Promise<string>) =>
  createHttpApi({
    baseUrl: API_URL,
    getToken,
    onReach: () => undefined,
    now: () => Date.now(),
  });

const urlSafe = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

const workerHere = () =>
  navigator.serviceWorker.getRegistration(withBasePath("/"));

const subscriptionHere = async () =>
  (await workerHere())?.pushManager.getSubscription();

/**
 * The push service refuses everything for it from now on, and the server then deletes it. Signing out does not wait for
 * `exclusive`: that call can take long, and ends its own subscription when it finds nobody signed in. What is already
 * on display goes, too, because the next person with this device could read it.
 */
export async function endPush(): Promise<void> {
  await (await subscriptionHere())?.unsubscribe();
  writeMark(null);
  // It has ended, so nobody needs to hear when this part fails.
  const shown = (await workerHere())?.getNotifications().catch(() => []);
  (await shown)?.forEach((notification) => notification.close());
}

/** Always a new address: messages for whoever was here before still go to the old one. */
async function subscribe(): Promise<PushSubscription> {
  await (await subscriptionHere())?.unsubscribe();
  // Else it would never be ready.
  if (!(await workerHere())) throw new Error("no worker");
  const { pushManager } = await navigator.serviceWorker.ready;
  return pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: KEY,
  });
}

const signInOf = (accessToken: string) =>
  Number(claimsOf(accessToken).auth_time);

async function register(
  session: Session,
  subscription: PushSubscription,
): Promise<void> {
  const { endpoint } = subscription;
  const { p256dh, auth } = subscription.toJSON().keys as {
    p256dh: string;
    auth: string;
  };
  const language = currentLanguage();
  let token = "";
  const api = apiWith(async (refused) => {
    token = await session.getAccessToken(Boolean(refused));
    return token;
  });
  await api.savePush({ endpoint, p256dh, auth, language });
  // Whoever has signed out in the meantime must not get anything. There was nothing to remove for them yet.
  if (!session.getState().stays) throw new Error("signed out");
  // The first token can have been refused, so only the last one tells which sign-in the server knows.
  writeMark([endpoint, language, signInOf(token)].join(" "));
}

/** Asks the person first; call it right after a tap. Rejects when it is allowed but did not work. */
export async function enablePush(
  session: Session,
): Promise<NotificationPermission> {
  const answer = await Notification.requestPermission();
  if (answer !== "granted") return answer;
  await exclusive(async () => {
    try {
      await register(session, await subscribe());
    } catch (error) {
      await endPush();
      throw error;
    }
  });
  return answer;
}

/** Needs no call to the server, so it works without a connection. */
export function disablePush(): Promise<void> {
  return exclusive(endPush);
}

/**
 * Brings browser and server together again. The worker cannot do it when an address changes, because it has no token.
 * One without the other is left over from a sign-out that was cut off, or the browser has ended it.
 */
export function syncPush(session: Session | null): Promise<void> {
  return exclusive(async () => {
    const subscription = await subscriptionHere();
    const mark = readMark();
    if (!KEY || !subscription || !mark) return endPush();
    if (!session?.getState().stays) return;

    const [endpoint, language, signIn] = mark.split(" ");
    const { applicationServerKey } = subscription.options;
    // The server has forgotten every device, or signs with another key. After a LATER sign-in in another tab the device
    // belongs to that one: each tab would take it from the other for ever.
    const isOld =
      Number(signIn) < signInOf(await session.getAccessToken()) ||
      !applicationServerKey ||
      urlSafe(applicationServerKey) !== KEY;
    const isSame =
      endpoint === subscription.endpoint && language === currentLanguage();
    if (isSame && !isOld) return;
    try {
      await register(session, isOld ? await subscribe() : subscription);
    } catch (error) {
      // Without a connection the mark stays as it was, so the next time tries again. Else it is off, and shows it.
      if (!(error instanceof ApiError && isTransient(error))) await endPush();
    }
  });
}

/** Ends the notifications on all devices of the account. */
export function removePushes(accessToken: string): Promise<void> {
  return apiWith(async () => accessToken).removePushes();
}
