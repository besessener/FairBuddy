import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { App } from "./support/app";
import { expect, PHONE, stored, test as base } from "./support/test";

const SITE = "http://localhost:4173";

/** The same site at an address of its own, where a new version can be put online. */
class Host {
  isNew = false;
  private readonly server: Server = createServer((request, response) => {
    void fetch(SITE + request.url).then(async (answer) => {
      let body = Buffer.from(await answer.arrayBuffer());
      if (this.isNew && request.url?.endsWith("/sw.js")) {
        const next = body
          .toString()
          .replace(/VERSION = "\w+"/, 'VERSION="next"');
        body = Buffer.from(next);
      }
      response.writeHead(answer.status, {
        "content-type": answer.headers.get("content-type") ?? "",
      });
      response.end(body);
    });
  });

  async start(): Promise<string> {
    await new Promise<void>((done) => this.server.listen(0, done));
    return `http://localhost:${(this.server.address() as AddressInfo).port}`;
  }
  stop(): void {
    this.server.closeAllConnections();
    this.server.close();
  }
}

/** Only the new version is left. It may reload the page while we ask. */
const isUpToDate = ({ page }: App) =>
  page
    .evaluate(() => caches.keys())
    .then(
      (names) => names.join() === "fairbuddy-next",
      () => false,
    );

const test = base.extend<{ host: Host; visitor: App }>({
  host: async ({}, provide) => {
    const host = new Host();
    await provide(host);
    host.stop();
  },
  visitor: async ({ device, host }, provide) => {
    const origin = await host.start();
    await provide(
      await device({
        baseURL: `${origin}/FairBuddy/`,
        viewport: PHONE,
        storageState: stored({ "fairbuddy.mode": "trial" }, origin),
      }),
    );
  },
});
test.use({ worker: true });

test("a new version is offered, never forced on somebody who is typing", async ({
  host,
  visitor: app,
}) => {
  const { page } = app;
  await app.startGroup({ name: "Oslo", me: "Robin" });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.reload();
  await app.newExpense.click();
  await app.typeAmount("12");
  await app.title.fill("Ferry");

  host.isNew = true;
  // What the browser does by itself every now and then.
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration?.update();
  });
  await expect(app.status).toContainText("A new version is ready.");
  await expect(app.title).toHaveValue("Ferry");
  await app.save.click();
  await expect(app.entry("Ferry")).toBeVisible();

  await app.press("Reload", app.status).click();
  await expect(app.status).not.toContainText("A new version is ready.");
  await expect(app.entry("Ferry")).toBeVisible();
  await expect.poll(() => isUpToDate(app)).toBe(true);
});

test("whoever closes the app has the new version the next time", async ({
  host,
  visitor: app,
}) => {
  const { page } = app;
  await app.startGroup({ name: "Oslo", me: "Robin" });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  host.isNew = true;
  await page.reload();
  await expect(app.status).toContainText("A new version is ready.");
  const next = new App(await page.context().newPage());
  await page.close();

  await next.open("groups/");
  await expect.poll(() => isUpToDate(next)).toBe(true);
  await expect(next.status).toContainText("Only on this device");
  await expect(next.status).not.toContainText("A new version is ready.");
});
