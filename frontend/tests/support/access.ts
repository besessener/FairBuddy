import type { Page } from "@playwright/test";

import contract from "../../app/lib/auth/cognito.contract.json";
import type { App } from "./app";
import { API } from "./people";

/** Another local API, where the number of accounts is limited. The other tests run at the same time and need no invite. */
export const LIMITED_API = "http://localhost:4175";
/** The local service sends this one to everybody who is let in. */
export const START_PASSWORD = "start-with-this-123";

/** Like `fairbuddy:maxAccounts`. Null: everybody may sign up. */
export async function setLimit(limit: number | null): Promise<void> {
  const body = JSON.stringify({ limit });
  await fetch(`${LIMITED_API}/_access`, { method: "POST", body });
}

/** The emails to the owner of the site since the last call. */
export async function takeMails(): Promise<
  { subject: string; text: string }[]
> {
  const answer = await fetch(`${LIMITED_API}/_mails`);
  return (await answer.json()) as { subject: string; text: string }[];
}

/** From now on this browser talks to the API with the limit. */
export async function goToLimitedApi({ page }: App): Promise<void> {
  await page
    .context()
    .route(`${API}/**`, (route) =>
      route.continue({ url: route.request().url().replace(API, LIMITED_API) }),
    );
}

type Answer = { status?: number; json?: unknown };
/** Of `/public/access`, and of the same with a code, by their method. */
interface Answers {
  GET?: Answer;
  POST?: Answer;
}

/** Plays the API that limits the accounts. A second call takes the place of the first. */
export async function playAccess(page: Page, answers: Answers): Promise<void> {
  await page.route(/\/public\/access/, (route) => {
    const answer = answers[route.request().method() as keyof Answers];
    const headers = { "access-control-allow-origin": "*" };
    return answer ? route.fulfill({ headers, ...answer }) : route.fallback();
  });
}
export const refusal = (status: number, code: string, field?: string) => ({
  status,
  json: {
    error: { code, fields: field ? [{ path: field, code: "format" }] : [] },
  },
});
export const ROOM = { json: { limit: 100, isFull: false } };
export const NO_ROOM = { json: { limit: 100, isFull: true } };

/** Plays the sign-in service for somebody who still has the start password. */
export async function playStartPassword(page: Page): Promise<void> {
  const { response } = contract.operations.find(
    ({ name }) => name === "InitiateAuth with a start password",
  )!;
  await page.route(`${API}/auth/`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          headers: { "access-control-allow-origin": "*" },
          json: response,
        })
      : route.fallback(),
  );
}

/** Asks for an account without an invite. */
export async function ask(
  app: App,
  email: string,
  name: string,
): Promise<void> {
  const { page } = app;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Your name").fill(name);
  await app.press("Ask for access", page.getByRole("main")).click();
}
