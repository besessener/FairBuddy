import type {
  ApiClient,
  ApiErrorBody,
  ApiErrorCode,
  Group,
  GroupView,
  ImageId,
  IsoTime,
} from "../client";
import { ApiError, isTransient, withRetry } from "./retry";

const TIMEOUT_MS = 10_000;
const UPLOAD_TIMEOUT_MS = 60_000;
const KEEP_URL_MS = 50 * 60_000;

export interface HttpPorts {
  baseUrl: string;
  /** Rejects with `ApiError`. With `refused`, that token was not accepted: get another one. */
  getToken(refused?: string): Promise<string>;
  /** Whether the last request got an answer. */
  onReach(isReached: boolean): void;
  now(): number;
  fetch?: typeof fetch;
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
type Query = Record<string, string | number | undefined>;
interface Options {
  body?: unknown;
  query?: Query;
  signal?: AbortSignal;
  isPublic?: boolean;
}

function urlOf(baseUrl: string, path: string, query: Query = {}): string {
  const params = Object.entries(query)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  const start = baseUrl.replace(/\/$/, "") + path;
  return params.length > 0 ? `${start}?${params.join("&")}` : start;
}

function path(strings: TemplateStringsArray, ...ids: string[]): string {
  return String.raw({ raw: strings }, ...ids.map(encodeURIComponent));
}

/** What a status means when the answer has no body of ours, for example from the gateway. */
function codeOf(status: number): ApiErrorCode {
  if (status === 401) return "unauthorized";
  if (status === 404) return "not_found";
  if (status === 410) return "account_deleted";
  if (status === 413) return "too_large";
  if (status === 429) return "throttled";
  if (status === 503) return "busy";
  return status < 500 && status !== 408 && status !== 425
    ? "invalid"
    : "internal";
}

/** Seconds, or a date. */
function retryAfterOf(response: Response, now: number): number | undefined {
  const header = response.headers.get("retry-after");
  if (!header) return undefined;
  const ms = /^[0-9]+$/.test(header)
    ? Number(header) * 1000
    : Date.parse(header) - now;
  return Number.isNaN(ms) ? undefined : Math.max(0, ms);
}

async function errorOf(response: Response, now: number): Promise<ApiError> {
  const { status } = response;
  const body = (await response.json().catch(() => null)) as ApiErrorBody | null;
  const { code, fields, current } = body?.error ?? {};
  return new ApiError(status, code ?? codeOf(status), {
    fields,
    current,
    retryAfterMs: retryAfterOf(response, now),
  });
}

export function createHttpApi({
  baseUrl,
  getToken,
  onReach,
  now,
  fetch: request = (...args) => fetch(...args),
}: HttpPorts): ApiClient {
  const imageUrls = new Map<ImageId, { url: string; at: number }>();

  /** Rejects with `ApiError` without an answer in time, or with the reason of `signal`. */
  async function call<R>(
    url: string,
    init: RequestInit,
    timeoutMs: number,
    read: (response: Response) => Promise<R>,
    signal?: AbortSignal,
  ): Promise<R> {
    const abort = new AbortController();
    const giveUp = () => abort.abort();
    const timer = setTimeout(giveUp, timeoutMs);
    signal?.addEventListener("abort", giveUp);
    try {
      signal?.throwIfAborted();
      const response = await request(url, {
        ...init,
        credentials: "omit",
        cache: "no-store",
        signal: abort.signal,
      });
      const result = await read(response);
      onReach(true);
      return result;
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof ApiError) {
        onReach(true);
        throw error;
      }
      // No connection, too slow, or an answer that is not ours, such as the login page of a hotel.
      onReach(false);
      throw new ApiError(0, "network");
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", giveUp);
    }
  }

  async function read(response: Response): Promise<unknown> {
    if (!response.ok) throw await errorOf(response, now());
    return response.status === 204 ? null : response.json();
  }

  async function sendOnce(
    method: Method,
    url: string,
    { body, signal, isPublic }: Options,
  ): Promise<unknown> {
    const attempt = (token: string | null) => {
      const headers = new Headers();
      if (token) headers.set("authorization", `Bearer ${token}`);
      const init: RequestInit = { method, headers };
      if (body !== undefined) {
        headers.set("content-type", "application/json");
        init.body = JSON.stringify(body);
      }
      return call(url, init, TIMEOUT_MS, read, signal);
    };
    if (isPublic) return attempt(null);
    const token = await getToken();
    try {
      return await attempt(token);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      return attempt(await getToken(token));
    }
  }

  /** The caller names the type, as `client.ts` and the server agree on it. */
  function send<R>(
    method: Method,
    target: string,
    options: Options = {},
  ): Promise<R> {
    const url = urlOf(baseUrl, target, options.query);
    const run = () => sendOnce(method, url, options);
    const isRead = method === "GET";
    return (isRead ? withRetry(run, isTransient, options.signal) : run()).then(
      withKnownImage,
    ) as Promise<R>;
  }

  /** Every answer signs a picture anew. The first address stays, so that the browser loads it once. */
  function withKnownUrl(group: Group): Group {
    const { imageId, imageUrl } = group;
    if (!imageId || !imageUrl) return group;
    const known = imageUrls.get(imageId);
    if (known && now() - known.at < KEEP_URL_MS) {
      return { ...group, imageUrl: known.url };
    }
    imageUrls.set(imageId, { url: imageUrl, at: now() });
    return group;
  }

  function withKnownImage(answer: unknown): unknown {
    if (answer === null || typeof answer !== "object") return answer;
    if ("imageUrl" in answer) return withKnownUrl(answer as Group);
    if ("group" in answer) {
      const { group } = answer as { group: Group };
      return { ...answer, group: withKnownUrl(group) };
    }
    if ("groups" in answer) {
      const { groups } = answer as { groups: Group[] };
      return { ...answer, groups: groups.map(withKnownUrl) };
    }
    return answer;
  }

  /** The storage answers 204 without a body; its errors are not ours. */
  async function readUpload(response: Response): Promise<void> {
    const { status, ok } = response;
    if (!ok) throw new ApiError(status, status < 500 ? "invalid" : "internal");
  }

  /** Asks for a form and sends it back with the picture. */
  async function upload(target: string, jpeg: Blob): Promise<ImageId> {
    const { imageId, upload } = await send<{
      imageId: ImageId;
      upload: { url: string; fields: Record<string, string> };
    }>("POST", target);
    const form = new FormData();
    for (const [name, value] of Object.entries(upload.fields)) {
      form.append(name, value);
    }
    form.append("file", jpeg); // the storage ignores what comes after the file
    const init = { method: "POST", body: form };
    await call(upload.url, init, UPLOAD_TIMEOUT_MS, readUpload);
    return imageId;
  }

  return {
    kind: "cloud",

    getHome: (signal) => send("GET", "/home", { signal }),
    putProfile: (body) => send("PUT", "/me", { body }),
    uploadProfileImage: (jpeg) => upload("/me/images", jpeg),
    setProfileImage: (imageId) =>
      send("PUT", "/me/image", { body: { imageId } }),
    deleteProfileImage: () => send("DELETE", "/me/image"),
    getFaces: (images, signal) =>
      send("GET", "/faces", { query: { ids: images.join() }, signal }),
    deleteAccount: () => send("DELETE", "/me"),
    getMyPaymentDetails: (signal) =>
      send("GET", "/me/payment-details", { signal }),
    putMyPaymentDetails: (body) => send("PUT", "/me/payment-details", { body }),
    savePush: (body) => send("PUT", "/me/push", { body }),
    removePushes: () => send("DELETE", "/me/push"),

    createGroup: (body) => send("POST", "/groups", { body }),
    getGroup: (group, query, signal) =>
      send<GroupView | null>("GET", path`/groups/${group}`, {
        query: { ...query },
        signal,
      }),
    updateGroup: (group, body) =>
      send("PATCH", path`/groups/${group}`, { body }),
    deleteGroup: (group, version) =>
      send("DELETE", path`/groups/${group}`, { query: { version } }),
    restoreGroup: (group) => send("POST", path`/groups/${group}/restore`),
    updateGroupLink: (group, body) =>
      send("PATCH", path`/groups/${group}/me`, { body }),
    uploadImage: (group, jpeg) => upload(path`/groups/${group}/images`, jpeg),
    getImageUrl: (group, image, signal) =>
      send<{ url: string; expiresAt: IsoTime }>(
        "GET",
        path`/groups/${group}/images/${image}`,
        { signal },
      ),
    setGroupImage: (group, imageId) =>
      send("PUT", path`/groups/${group}/image`, { body: { imageId } }),
    deleteGroupImage: (group) => send("DELETE", path`/groups/${group}/image`),

    addMember: (group, body) =>
      send("POST", path`/groups/${group}/members`, { body }),
    renameMember: (group, member, name) =>
      send("PATCH", path`/groups/${group}/members/${member}`, {
        body: { name },
      }),
    removeMember: (group, member) =>
      send("DELETE", path`/groups/${group}/members/${member}`),
    claimMember: (group, member) =>
      send("POST", path`/groups/${group}/members/${member}/claim`),
    getMemberPaymentDetails: (group, member, signal) =>
      send("GET", path`/groups/${group}/members/${member}/payment-details`, {
        signal,
      }),

    getInvite: (group, reset) =>
      send("POST", path`/groups/${group}/invite`, { body: { reset } }),
    previewInvite: (code, signal) =>
      send("GET", path`/public/invites/${code}`, { signal, isPublic: true }),
    openInvite: (code, signal) =>
      send("GET", path`/invites/${code}`, { signal }),
    joinInvite: (code, body) =>
      send("POST", path`/invites/${code}/join`, { body }),

    listEntries: (group, query, signal) =>
      send("GET", path`/groups/${group}/entries`, {
        query: { ...query },
        signal,
      }),
    createEntry: (group, body) =>
      send("POST", path`/groups/${group}/entries`, { body }),
    importEntries: (group, entries) =>
      send("POST", path`/groups/${group}/entries/batch`, { body: { entries } }),
    getEntry: (group, entry, signal) =>
      send("GET", path`/groups/${group}/entries/${entry}`, { signal }),
    updateEntry: (group, entry, body) =>
      send("PUT", path`/groups/${group}/entries/${entry}`, { body }),
    deleteEntry: (group, entry, version) =>
      send("DELETE", path`/groups/${group}/entries/${entry}`, {
        query: { version },
      }),
    restoreEntry: (group, entry) =>
      send("POST", path`/groups/${group}/entries/${entry}/restore`),
    confirmEntry: (group, entry) =>
      send("POST", path`/groups/${group}/entries/${entry}/confirm`),
    setEntryImage: (group, entry, imageId) =>
      send("PUT", path`/groups/${group}/entries/${entry}/image`, {
        body: { imageId },
      }),
    deleteEntryImage: (group, entry) =>
      send("DELETE", path`/groups/${group}/entries/${entry}/image`),

    async listRules(group, signal) {
      const { items } = await send<{
        items: Awaited<ReturnType<ApiClient["listRules"]>>;
      }>("GET", path`/groups/${group}/rules`, { signal });
      return items;
    },
    createRule: (group, body) =>
      send("POST", path`/groups/${group}/rules`, { body }),
    updateRule: (group, rule, body) =>
      send("PUT", path`/groups/${group}/rules/${rule}`, { body }),
    deleteRule: (group, rule, version) =>
      send("DELETE", path`/groups/${group}/rules/${rule}`, {
        query: { version },
      }),

    listGroupActivity: (group, query, signal) =>
      send("GET", path`/groups/${group}/activity`, {
        query: { ...query },
        signal,
      }),
    listActivity: (query, signal) =>
      send("GET", "/activity", { query: { ...query }, signal }),
  };
}
