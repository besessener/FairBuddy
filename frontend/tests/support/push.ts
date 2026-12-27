import type { BrowserContext, Page, Worker } from "@playwright/test";

import type { App } from "./app";
import { expect } from "./test";

const API = "http://localhost:4174";

/**
 * The browsers of tests have no push service and allow no notifications, so the page gets both from here. They last as
 * long as the storage, like the real ones. `answer` is what the person says when the browser asks.
 */
export const pretendPush = (
  page: Page,
  permission: NotificationPermission = "default",
  answer: NotificationPermission = "granted",
) =>
  page.addInitScript(
    ({ permission, answer }) => {
      interface Held {
        permission: NotificationPermission;
        endpoint: string | null;
        key: string;
      }
      const held = (): Partial<Held> =>
        JSON.parse(localStorage.getItem("test.push") ?? "{}");
      const hold = (change: Partial<Held>) =>
        localStorage.setItem(
          "test.push",
          JSON.stringify({ ...held(), ...change }),
        );
      const bytesOf = (text: string) =>
        Uint8Array.from(
          atob(text.replaceAll("-", "+").replaceAll("_", "/")),
          (sign) => sign.charCodeAt(0),
        );
      const pushManager = {
        getSubscription: async () => {
          const { endpoint, key } = held();
          if (!endpoint) return null;
          return {
            endpoint,
            options: { applicationServerKey: bytesOf(key!).buffer },
            toJSON: () => ({
              // Any point will do: the local server does not encrypt.
              keys: { p256dh: key, auth: "A".repeat(22) },
            }),
            unsubscribe: async () => (hold({ endpoint: null }), true),
          };
        },
        subscribe: async ({
          applicationServerKey,
        }: {
          applicationServerKey: string;
        }) => {
          const id = crypto.randomUUID();
          const endpoint = `https://updates.push.services.mozilla.com/wpush/v2/${id}`;
          hold({ endpoint, key: applicationServerKey });
          return pushManager.getSubscription();
        },
      };
      // Some browsers of tests lack all of it.
      window.PushManager ??= class {} as unknown as typeof PushManager;
      Object.defineProperty(window, "Notification", {
        value: {
          get permission() {
            return held().permission ?? permission;
          },
          requestPermission: async () => {
            if (held().permission !== "granted") hold({ permission: answer });
            return held().permission;
          },
        },
      });
      // Beside the real worker only this is not real.
      if (navigator.serviceWorker) {
        Object.assign(PushManager.prototype, pushManager);
        return;
      }
      const registration = Object.assign(new EventTarget(), {
        pushManager,
        getNotifications: async () => [],
      });
      const container = Object.assign(new EventTarget(), {
        ready: Promise.resolve(registration),
        getRegistration: async () => registration,
        register: async () => registration,
      });
      Object.defineProperty(navigator, "serviceWorker", { value: container });
    },
    { permission, answer },
  );

/** The address that this browser has given to the server. */
export const endpointOf = (page: Page) =>
  page.evaluate(
    () =>
      (
        JSON.parse(localStorage.getItem("test.push") ?? "{}") as {
          endpoint?: string | null;
        }
      ).endpoint ?? null,
  );

export const theSwitch = ({ page }: App) =>
  page.getByRole("switch", { name: "On this device" });

export async function turnOn(app: App): Promise<void> {
  await app.open("settings/");
  // The switch moves only when the server has it, so `check()` would complain.
  await theSwitch(app).click();
  await expect(theSwitch(app)).toBeChecked();
}

interface Push {
  endpoint: string;
  payload: { web_push: number; notification: Record<string, string> };
}

/** What the server has sent since the last call, to everybody. */
export async function pushes(): Promise<Push[]> {
  return (await (await fetch(`${API}/_pushes`)).json()) as Push[];
}

interface Shown {
  title: string;
  options: NotificationOptions & { data: string };
}

/** The service worker with the parts of the browser that it needs for notifications. */
export class Phone {
  private constructor(
    private readonly context: BrowserContext,
    private readonly worker: Worker,
  ) {}

  static async of({ page }: App): Promise<Phone> {
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    const [worker] = page.context().serviceWorkers();
    await worker!.evaluate(() => {
      const scope = self as unknown as {
        registration: { showNotification: unknown };
        clients: { openWindow: unknown };
        WindowClient: { prototype: { focus: unknown } };
        shown: unknown[];
        opened: string[];
      };
      scope.shown = [];
      scope.opened = [];
      scope.registration.showNotification = async (
        title: string,
        options: object,
      ) => void scope.shown.push({ title, options });
      // Both want a real tap.
      scope.clients.openWindow = async (url: string) =>
        void scope.opened.push(url);
      scope.WindowClient.prototype.focus = async () => undefined;
    });
    return new Phone(page.context(), worker!);
  }

  /** Brings a message to the worker as the browser does, once it is decrypted. */
  async deliver(page: Page, payload: object): Promise<Shown> {
    const client = await this.context.newCDPSession(page);
    const registered = new Promise<string>((resolve) =>
      client.on("ServiceWorker.workerRegistrationUpdated", (event) =>
        resolve(event.registrations[0]!.registrationId),
      ),
    );
    await client.send("ServiceWorker.enable");
    await client.send("ServiceWorker.deliverPushMessage", {
      origin: new URL(page.url()).origin,
      registrationId: await registered,
      data: JSON.stringify(payload),
    });
    const last = () =>
      this.worker.evaluate(() =>
        (self as unknown as { shown: Shown[] }).shown.pop(),
      );
    let shown: Shown | undefined;
    await expect.poll(async () => Boolean((shown = await last()))).toBe(true);
    await client.detach();
    return shown!;
  }

  /** Returns the address that the worker had to open, because the app was not there. */
  tap({ options }: Shown): Promise<string | undefined> {
    return this.worker.evaluate(async (data) => {
      const event = new Event("notificationclick");
      let isClosed = false;
      let work: Promise<unknown> | undefined;
      Object.assign(event, {
        notification: { data, close: () => (isClosed = true) },
        waitUntil: (promise: Promise<unknown>) => (work = promise),
      });
      self.dispatchEvent(event);
      await work;
      if (!isClosed) throw new Error("The notification is still there.");
      return (self as unknown as { opened: string[] }).opened.pop();
    }, options.data);
  }
}
