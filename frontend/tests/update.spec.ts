import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { json } from "node:stream/consumers";

import type { App } from "./support/app";
import { closeAndReturn, openPlain, type Visit } from "./support/plain";
import { SITE } from "./support/site";
import { expect, PHONE, stored, test as base } from "./support/test";

const ROUNDS = 4;

/** The same site at an address of its own, where a new version can be put online. */
class Host {
  isNew = false;
  private tell!: (visits: Visit[]) => void;
  readonly visits = new Promise<Visit[]>((resolve) => {
    this.tell = resolve;
  });
  private readonly server: Server = createServer((request, response) => {
    if (request.url === "/visitor/sw.js") {
      response.writeHead(200, { "content-type": "text/javascript" });
      return response.end();
    }
    if (request.url === "/visitor/") {
      response.writeHead(200, { "content-type": "text/html" });
      return response.end(
        `<script>(${closeAndReturn.toString()})(${ROUNDS}, "${SITE.pathname}")</script>`,
      );
    }
    if (request.url?.startsWith("/version")) {
      this.isNew = request.url.endsWith("new");
      return response.end();
    }
    if (request.url === "/visits") {
      void json(request).then((visits) => this.tell(visits as Visit[]));
      return response.end();
    }
    void fetch(SITE.origin + request.url).then(async (answer) => {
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
        baseURL: origin + SITE.pathname,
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
  // When the browser holds on to the old version, the app itself needs more than five seconds, see `takeOver`.
  await expect(app.status).not.toContainText("A new version is ready.", {
    timeout: 10_000,
  });
  await expect(app.entry("Ferry")).toBeVisible();
  await expect.poll(() => isUpToDate(app)).toBe(true);
});

test("whoever closes the app has the new version the next time", async ({
  host,
}, info) => {
  test.slow();
  const origin = await host.start();
  const close = openPlain(`${origin}/visitor/`, info.outputPath("profile"));
  const visits = await host.visits.finally(close);
  expect(visits).toHaveLength(ROUNDS);
  for (const { isNew, text } of visits) {
    expect(isNew).toBe(true);
    expect(text).toContain("Only on this device");
    expect(text).not.toContain("A new version is ready.");
  }
});
