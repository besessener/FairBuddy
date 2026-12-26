import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ApiClient, Group } from "../client";
import { G, groupInput, input, JPEG, PROFILE } from "./fixtures.mjs";
import { createHttpApi } from "./http";
import { ApiError } from "./retry";

const URL = "https://api.example.com/v1";
const E = "01JGENTRY00000000000000001";
const M = "01JGMEMBER000000000000BEN0";
const I = "01JG1MAGE00000000000000001";
const R = "01JGRENT000000000000000000";

type Answer = () => Response | Promise<Response>;
let answers: Answer[];
const fetch = vi.fn<typeof globalThis.fetch>();
const getToken = vi.fn<(refused?: string) => Promise<string>>();
const onReach = vi.fn();
let now: number;
let api: ApiClient;

const json =
  (body: unknown, status = 200, headers = {}) =>
  () =>
    Response.json(body, { status, headers });
const refusal = (status: number, code: string, headers = {}) =>
  json({ error: { code, message: "" } }, status, headers);
const empty = () => new Response(null, { status: 204 });
const down = () => Promise.reject(new TypeError("Failed to fetch"));
const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => null,
    (reason: ApiError) => reason,
  );
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
};
const requests = () =>
  fetch.mock.calls.map(([url, init]) => ({
    url: String(url).replace(URL, ""),
    method: init?.method,
    body:
      typeof init?.body === "string"
        ? (JSON.parse(init.body) as unknown)
        : undefined,
    token: new Headers(init?.headers).get("authorization"),
  }));

beforeEach(() => {
  vi.useFakeTimers();
  answers = [];
  now = Date.parse("2026-06-15T12:00:00Z");
  fetch.mockReset().mockImplementation(async () => {
    const answer = answers.shift();
    return answer ? answer() : Response.json({});
  });
  getToken.mockReset().mockResolvedValue("token");
  onReach.mockReset();
  api = createHttpApi({
    baseUrl: `${URL}/`,
    getToken,
    onReach,
    now: () => now,
    fetch,
  });
});
afterEach(() => void vi.useRealTimers());

describe("the routes", () => {
  const update = { ...input(), version: 3 };
  const rule = {
    every: "month" as const,
    start: "2026-06-01",
    end: null,
    template: {
      title: "Rent",
      note: "",
      category: "home" as const,
      amount: 1,
      payers: {},
      split: { mode: "equal" as const, members: [] },
    },
  };
  const details = { paypal: null, bank: null, other: null };
  const push = {
    endpoint: "https://push.example.com/1",
    p256dh: "BQ",
    auth: "AA",
    language: "de" as const,
  };
  const join = { memberId: null, id: M, name: "Ben" } as never;
  const calls: [
    string,
    string,
    unknown,
    (client: ApiClient) => Promise<unknown>,
  ][] = [
    ["GET", "/home", undefined, (c) => c.getHome()],
    ["PUT", "/me", PROFILE, (c) => c.putProfile(PROFILE)],
    ["DELETE", "/me", undefined, (c) => c.deleteAccount()],
    ["PUT", "/me/image", { imageId: I }, (c) => c.setProfileImage(I)],
    ["DELETE", "/me/image", undefined, (c) => c.deleteProfileImage()],
    ["GET", `/faces?ids=${I}%2C${E}`, undefined, (c) => c.getFaces([I, E])],
    ["GET", "/me/payment-details", undefined, (c) => c.getMyPaymentDetails()],
    [
      "PUT",
      "/me/payment-details",
      details,
      (c) => c.putMyPaymentDetails(details),
    ],
    ["PUT", "/me/push", push, (c) => c.savePush(push)],
    ["DELETE", "/me/push", undefined, (c) => c.removePushes()],
    ["POST", "/groups", groupInput(), (c) => c.createGroup(groupInput())],
    ["GET", `/groups/${G}`, undefined, (c) => c.getGroup(G)],
    [
      "GET",
      `/groups/${G}?entries=200`,
      undefined,
      (c) => c.getGroup(G, { entries: 200 }),
    ],
    [
      "GET",
      `/groups/${G}?known=0&since=${E}`,
      undefined,
      (c) => c.getGroup(G, { known: 0, since: E }),
    ],
    [
      "PATCH",
      `/groups/${G}`,
      { version: 2, name: "x" },
      (c) => c.updateGroup(G, { version: 2, name: "x" }),
    ],
    ["DELETE", `/groups/${G}?version=2`, undefined, (c) => c.deleteGroup(G, 2)],
    ["POST", `/groups/${G}/restore`, undefined, (c) => c.restoreGroup(G)],
    [
      "PATCH",
      `/groups/${G}/me`,
      { seen: 4 },
      (c) => c.updateGroupLink(G, { seen: 4 }),
    ],
    ["GET", `/groups/${G}/images/${I}`, undefined, (c) => c.getImageUrl(G, I)],
    ["PUT", `/groups/${G}/image`, { imageId: I }, (c) => c.setGroupImage(G, I)],
    ["DELETE", `/groups/${G}/image`, undefined, (c) => c.deleteGroupImage(G)],
    [
      "POST",
      `/groups/${G}/members`,
      { id: M, name: "Ben" },
      (c) => c.addMember(G, { id: M, name: "Ben" }),
    ],
    [
      "PATCH",
      `/groups/${G}/members/${M}`,
      { name: "Benni" },
      (c) => c.renameMember(G, M, "Benni"),
    ],
    [
      "DELETE",
      `/groups/${G}/members/${M}`,
      undefined,
      (c) => c.removeMember(G, M),
    ],
    [
      "POST",
      `/groups/${G}/members/${M}/claim`,
      undefined,
      (c) => c.claimMember(G, M),
    ],
    [
      "GET",
      `/groups/${G}/members/${M}/payment-details`,
      undefined,
      (c) => c.getMemberPaymentDetails(G, M),
    ],
    [
      "POST",
      `/groups/${G}/invite`,
      { reset: true },
      (c) => c.getInvite(G, true),
    ],
    ["GET", "/public/invites/a%2Fb", undefined, (c) => c.previewInvite("a/b")],
    ["GET", "/invites/a%2Fb", undefined, (c) => c.openInvite("a/b")],
    ["POST", "/invites/code/join", join, (c) => c.joinInvite("code", join)],
    [
      "GET",
      `/groups/${G}/entries?before=2026-06-01_${E}&limit=20`,
      undefined,
      (c) =>
        c.listEntries(G, {
          before: `2026-06-01_${E}`,
          limit: 20,
          from: undefined,
        }),
    ],
    [
      "POST",
      `/groups/${G}/entries`,
      { ...input(), id: E },
      (c) => c.createEntry(G, { ...input(), id: E }),
    ],
    [
      "POST",
      `/groups/${G}/entries/batch`,
      { entries: [{ ...input(), id: E }] },
      (c) => c.importEntries(G, [{ ...input(), id: E }]),
    ],
    ["GET", `/groups/${G}/entries/${E}`, undefined, (c) => c.getEntry(G, E)],
    [
      "PUT",
      `/groups/${G}/entries/${E}`,
      update,
      (c) => c.updateEntry(G, E, update),
    ],
    [
      "DELETE",
      `/groups/${G}/entries/${E}?version=3`,
      undefined,
      (c) => c.deleteEntry(G, E, 3),
    ],
    [
      "POST",
      `/groups/${G}/entries/${E}/restore`,
      undefined,
      (c) => c.restoreEntry(G, E),
    ],
    [
      "POST",
      `/groups/${G}/entries/${E}/confirm`,
      undefined,
      (c) => c.confirmEntry(G, E),
    ],
    [
      "PUT",
      `/groups/${G}/entries/${E}/image`,
      { imageId: I },
      (c) => c.setEntryImage(G, E, I),
    ],
    [
      "DELETE",
      `/groups/${G}/entries/${E}/image`,
      undefined,
      (c) => c.deleteEntryImage(G, E),
    ],
    ["GET", `/groups/${G}/rules`, undefined, (c) => c.listRules(G)],
    [
      "POST",
      `/groups/${G}/rules`,
      { ...rule, id: R },
      (c) => c.createRule(G, { ...rule, id: R }),
    ],
    [
      "PUT",
      `/groups/${G}/rules/${R}`,
      { ...rule, version: 1, status: "paused" },
      (c) => c.updateRule(G, R, { ...rule, version: 1, status: "paused" }),
    ],
    [
      "DELETE",
      `/groups/${G}/rules/${R}?version=1`,
      undefined,
      (c) => c.deleteRule(G, R, 1),
    ],
    [
      "GET",
      `/groups/${G}/activity?limit=5`,
      undefined,
      (c) => c.listGroupActivity(G, { limit: 5 }),
    ],
    [
      "GET",
      `/activity?before=${E}`,
      undefined,
      (c) => c.listActivity({ before: E }),
    ],
  ];

  it.each(calls)("%s %s", async (method, url, body, call) => {
    answers = [json({ items: "the answer" })];
    const result = await call(api);
    const token = url.startsWith("/public") ? null : "Bearer token";
    expect(requests()).toEqual([{ method, url, body, token }]);
    expect(result).toEqual(
      url.endsWith("/rules") && method === "GET"
        ? "the answer"
        : { items: "the answer" },
    );
    const init = fetch.mock.calls[0]?.[1];
    expect(init).toMatchObject({ credentials: "omit", cache: "no-store" });
    expect(new Headers(init?.headers).get("content-type")).toBe(
      body === undefined ? null : "application/json",
    );
  });

  it("answers with null when there is nothing to tell", async () => {
    answers = [empty];
    expect(await api.getGroup(G, { known: 3 })).toBeNull();
    expect(onReach).toHaveBeenLastCalledWith(true);
    expect(api.kind).toBe("cloud");
  });
});

describe("errors", () => {
  it("carry what the server says", async () => {
    const current = { id: E };
    const fields = [{ path: "amount", code: "range" }];
    answers = [
      json({ error: { code: "version_conflict", fields, current } }, 409),
    ];
    expect(await failure(api.deleteEntry(G, E, 1))).toMatchObject({
      status: 409,
      code: "version_conflict",
      fields,
      current,
    });
    expect(onReach).toHaveBeenLastCalledWith(true);
  });

  it.each([
    [404, "not_found"],
    [410, "account_deleted"],
    [413, "too_large"],
    [429, "throttled"],
    [503, "busy"],
    [400, "invalid"],
    [499, "invalid"],
    [408, "internal"],
    [425, "internal"],
    [500, "internal"],
    [502, "internal"],
  ])("%i without a body of ours is %s", async (status, code) => {
    answers = [() => new Response("<html>", { status })];
    expect(await failure(api.putProfile(PROFILE))).toMatchObject({
      status,
      code,
      fields: [],
      current: null,
    });
  });

  it("say when to come back, in seconds or as a date", async () => {
    const later = new Date(now + 90_000).toUTCString();
    const early = new Date(now - 5000).toUTCString();
    for (const [header, ms] of [
      ["7", 7000],
      [later, 90_000],
      [early, 0],
      ["soon", undefined],
    ] as const) {
      answers = [refusal(503, "busy", { "retry-after": header })];
      const { retryAfterMs } = await failure(api.putProfile(PROFILE));
      expect(retryAfterMs).toBe(ms);
    }
    answers = [refusal(503, "busy")];
    expect(
      (await failure(api.putProfile(PROFILE))).retryAfterMs,
    ).toBeUndefined();
  });
});

describe("the connection", () => {
  it("sends a write only once", async () => {
    answers = [down];
    expect(await failure(api.putProfile(PROFILE))).toMatchObject({
      status: 0,
      code: "network",
    });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onReach).toHaveBeenLastCalledWith(false);
  });

  it("tries a read three times", async () => {
    answers = [down, refusal(500, "internal"), json({ groups: [] })];
    const home = api.getHome();
    await vi.runAllTimersAsync();
    expect(await home).toEqual({ groups: [] });
    answers = [down, down, down, json({})];
    const failed = failure(api.getHome());
    await vi.runAllTimersAsync();
    expect((await failed).code).toBe("network");
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it("does not repeat a read that was refused", async () => {
    answers = [refusal(404, "not_found")];
    await failure(api.getGroup(G));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not believe an answer that is not JSON", async () => {
    answers = [() => new Response("<html>Welcome to our hotel</html>")];
    expect((await failure(api.putProfile(PROFILE))).code).toBe("network");
    expect(onReach).toHaveBeenLastCalledWith(false);
  });

  /** Never answers, but notices when it is given up. */
  const hang = () =>
    fetch.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () =>
            reject(new DOMException("aborted", "AbortError")),
          );
        }),
    );

  it("gives up after ten seconds", async () => {
    hang();
    const failed = failure(api.putProfile(PROFILE));
    const isDone = vi.fn();
    void failed.then(isDone);
    await vi.advanceTimersByTimeAsync(9999);
    expect(isDone).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect((await failed).code).toBe("network");
  });

  it("stops a read that nobody waits for, without calling it offline", async () => {
    hang();
    const abort = new AbortController();
    const reading = api.getHome(abort.signal);
    const reason = new Error("left the page");
    reading.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(10);
    abort.abort(reason);
    await expect(reading).rejects.toBe(reason);
    await expect(api.getHome(abort.signal)).rejects.toBe(reason);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(onReach).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("tokens", () => {
  it("are renewed once when the server refuses one", async () => {
    getToken.mockResolvedValueOnce("old").mockResolvedValueOnce("new");
    answers = [refusal(401, "unauthorized"), json(PROFILE)];
    expect(await api.putProfile(PROFILE)).toEqual(PROFILE);
    expect(getToken.mock.calls).toEqual([[], ["old"]]);
    expect(requests().map(({ token }) => token)).toEqual([
      "Bearer old",
      "Bearer new",
    ]);
  });

  it("end the attempt when the second is refused too", async () => {
    answers = [refusal(401, "x"), refusal(401, "unauthorized")];
    expect((await failure(api.putProfile(PROFILE))).status).toBe(401);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("are not asked for without need", async () => {
    answers = [refusal(403, "owner_only")];
    await failure(api.putProfile(PROFILE));
    expect(getToken).toHaveBeenCalledTimes(1);
    getToken.mockRejectedValue(new ApiError(0, "network"));
    expect((await failure(api.putProfile(PROFILE))).code).toBe("network");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("never leave for the storage of pictures", async () => {
    answers = [
      json(
        {
          imageId: I,
          upload: {
            url: "https://s3.example.com",
            fields: { key: "k", policy: "p" },
          },
        },
        201,
      ),
      empty,
    ];
    expect(await api.uploadImage(G, JPEG)).toBe(I);
    const [url, init] = fetch.mock.calls[1]!;
    expect(url).toBe("https://s3.example.com");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("authorization")).toBeNull();
    const form = init?.body as FormData;
    expect([...form.keys()]).toEqual(["key", "policy", "file"]);
    expect(form.get("policy")).toBe("p");
    expect((form.get("file") as Blob).size).toBe(JPEG.size);
  });

  it("lead to a form for a group or for myself", async () => {
    const form = json({
      imageId: I,
      upload: { url: "https://s3", fields: {} },
    });
    answers = [form, empty, form, empty];
    await api.uploadImage(G, JPEG);
    expect(await api.uploadProfileImage(JPEG)).toBe(I);
    expect(requests().map(({ method, url }) => `${method} ${url}`)).toEqual([
      `POST /groups/${G}/images`,
      "POST https://s3",
      "POST /me/images",
      "POST https://s3",
    ]);
  });

  it("says what is wrong with an upload", async () => {
    const start = json({
      imageId: I,
      upload: { url: "https://s3", fields: {} },
    });
    answers = [start, () => new Response("<Error/>", { status: 403 })];
    expect(await failure(api.uploadImage(G, JPEG))).toMatchObject({
      status: 403,
      code: "invalid",
    });
    answers = [start, () => new Response("<Error/>", { status: 500 })];
    expect((await failure(api.uploadImage(G, JPEG))).code).toBe("internal");
  });
});

describe("addresses of group pictures", () => {
  const group = (url: string | null, imageId: string | null = I) =>
    ({ id: G, imageId, imageUrl: url }) as Group;
  const read = async (answer: unknown) => {
    answers = [json(answer)];
    return api.getHome();
  };

  it("stay the same for fifty minutes, wherever they come from", async () => {
    expect(await read({ groups: [group("a")] })).toEqual({
      groups: [group("a")],
    });
    now += 50 * 60_000 - 1;
    expect(await read({ groups: [group("b")] })).toEqual({
      groups: [group("a")],
    });
    answers = [json({ group: group("c"), rule: 1 })];
    expect(await api.getGroup(G)).toEqual({ group: group("a"), rule: 1 });
    answers = [json(group("d"))];
    expect(await api.restoreGroup(G)).toEqual(group("a"));
    now += 1;
    expect(await read({ groups: [group("e")] })).toEqual({
      groups: [group("e")],
    });
  });

  it("belong to one picture", async () => {
    await read({ groups: [group("a")] });
    const other = group("b", "01JG1MAGE00000000000000002");
    expect(await read({ groups: [other] })).toEqual({ groups: [other] });
    const none = group(null, null);
    expect(await read({ groups: [none] })).toEqual({ groups: [none] });
  });
});

it("uses the browser's own fetch", async () => {
  vi.stubGlobal("fetch", fetch);
  const own = createHttpApi({
    baseUrl: URL,
    getToken,
    onReach,
    now: () => now,
  });
  await own.getHome();
  expect(fetch).toHaveBeenCalledTimes(1);
  vi.unstubAllGlobals();
});
