import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { ApiClient, GroupView } from "../client";
import { setClock } from "../clock";
import { memoryDatabase } from "./database";
import { ADA, BEN, entry, G, groupInput, JPEG, PROFILE } from "./fixtures.mjs";
import { createHttpApi } from "./http";
import { ApiError } from "./retry";
import { createTrialApi, type TrialClient } from "./trial";

// The same steps run against the server in pytest, so all three agree on what an operation does.

interface Step {
  as: string;
  operation: Exclude<keyof ApiClient, "kind">;
  args: unknown[];
  /** A part of what is returned. "$any" stands for any value. */
  result?: unknown;
  error?: string;
  /** Needs several people with an account, which a trial does not have. */
  accounts: boolean;
}
interface Scenario {
  today: string;
  steps: Step[];
}

const FILE = fileURLToPath(
  new URL("../../../../tests/vectors/scenario.json", import.meta.url),
);

const { today, steps } = JSON.parse(readFileSync(FILE, "utf8")) as Scenario;

/** Null when `expected` is part of `actual`, else the place where it is not. */
function difference(
  expected: unknown,
  actual: unknown,
  path = "result",
): string | null {
  if (expected === "$any") return actual === undefined ? path : null;
  if (expected === null || typeof expected !== "object") {
    return Object.is(expected, actual)
      ? null
      : `${path}: ${JSON.stringify(actual)} is not ${JSON.stringify(expected)}`;
  }
  if (actual === null || typeof actual !== "object") return path;
  if (Array.isArray(expected)) {
    const isSame = Array.isArray(actual) && actual.length === expected.length;
    if (!isSame) return `${path}: other length`;
  }
  for (const [key, value] of Object.entries(expected)) {
    const other = (actual as Record<string, unknown>)[key];
    const found = difference(value, other, `${path}.${key}`);
    if (found) return found;
  }
  return null;
}

async function play(client: ApiClient, { operation, args }: Step) {
  const method = client[operation] as (...all: unknown[]) => Promise<unknown>;
  try {
    return { result: await method(...args) };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { error: error.code };
  }
}

function check(
  step: Step,
  number: number,
  got: Awaited<ReturnType<typeof play>>,
) {
  const name = `step ${number + 1}, ${step.operation}`;
  expect(got.error, name).toBe(step.error);
  if (step.error || step.result === undefined) return;
  expect(difference(step.result, got.result), name).toBeNull();
}

beforeEach(() => setClock(() => Date.parse("2026-06-15T12:00:00Z")));
afterEach(() => setClock(null));

describe("tests/vectors/scenario.json", () => {
  it("is played by the trial", async () => {
    setClock(() => Date.parse(`${today}T12:00:00Z`));
    const people = new Map<string, TrialClient>();
    const databases = new Map<string, ReturnType<typeof memoryDatabase>>();
    for (const [number, step] of steps.entries()) {
      if (step.accounts) continue;
      if (!people.has(step.as)) {
        const database = memoryDatabase();
        databases.set(step.as, database);
        people.set(step.as, createTrialApi(database));
      }
      const image = imageOf(step);
      if (image) {
        const jpeg = await JPEG.arrayBuffer();
        await databases
          .get(step.as)!
          .transact(["images"], async (transaction) =>
            transaction.put("images", image, { jpeg }),
          );
      }
      check(step, number, await play(people.get(step.as)!, step));
    }
  });

  it("is understood by the client of the server", async () => {
    for (const [number, step] of steps.entries()) {
      const client = createHttpApi({
        baseUrl: "https://api.example.com",
        getToken: async () => step.as,
        onReach: () => undefined,
        now: () => Date.now(),
        fetch: async () => answerOf(step),
      });
      check(step, number, await play(client, step));
    }
  });
});

/** Uploads are not part of the scenario, so what it attaches has to be put there. */
function imageOf({ operation, args, error }: Step): string | null {
  const isAttached =
    operation === "setGroupImage" || operation === "setEntryImage";
  return isAttached && error !== "image_missing"
    ? (args.at(-1) as string)
    : null;
}

const STATUS: Record<string, number> = {
  unauthorized: 401,
  owner_only: 403,
  not_yours: 403,
  not_owing: 403,
  not_found: 404,
  invite_invalid: 404,
  account_deleted: 410,
  too_large: 413,
  invalid: 422,
};

/** The answer of the server as it was recorded. */
function answerOf({ operation, result, error }: Step): Response {
  if (error) {
    const body = {
      error: { code: error, message: "", fields: [], current: null },
    };
    return Response.json(body, { status: STATUS[error] ?? 409 });
  }
  if (result === null || result === undefined) {
    return new Response(null, { status: 204 });
  }
  return Response.json(operation === "listRules" ? { items: result } : result);
}

describe("comparing", () => {
  it("finds what is missing or different", () => {
    expect(difference({ a: "$any" }, { a: 0, b: 1 })).toBeNull();
    expect(difference({ a: "$any" }, { b: 1 })).toBe("result.a");
    expect(difference({ a: [1] }, { a: [1, 2] })).toContain("result.a");
    expect(difference({ a: { b: 1 } }, { a: { b: 2 } })).toContain(
      "result.a.b",
    );
    expect(difference({ a: null }, { a: 0 })).toContain("result.a");
  });
});

it("always tells who pays whom together with a group", async () => {
  const client = createTrialApi(memoryDatabase());
  await client.putProfile(PROFILE);
  await client.createGroup(groupInput());
  await client.createEntry(G, entry({ amount: 300 }));
  const view = (await client.getGroup(G)) as GroupView;
  expect(view.transfers).toHaveLength(2);
  expect(view.transfers).toContainEqual({ from: BEN, to: ADA, amount: 100 });
});
