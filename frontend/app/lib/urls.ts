import { withBasePath } from "./basePath";
import type {
  Category,
  EntryId,
  EntryKind,
  GroupId,
  IsoDate,
  MemberId,
} from "./client";
import { isUlid } from "./domain/ids";
import { CATEGORIES } from "./domain/limits";

const VIEWS = [
  "expenses",
  "balances",
  "activity",
  "insights",
  "recurring",
  "settings",
] as const;
const KINDS = ["expense", "refund", "payment"] as const satisfies EntryKind[];

export type GroupViewName = (typeof VIEWS)[number];

export interface GroupUrl {
  g: GroupId;
  view?: GroupViewName;
  e?: EntryId;
  edit?: boolean;
  new?: boolean;
  copy?: EntryId;
  settle?: boolean;
  payee?: MemberId;
  /** With `new`: who is preselected. With `settle`: who pays. */
  payer?: MemberId;
  q?: string;
  cat?: Category[];
  by?: MemberId;
  from?: IsoDate;
  to?: IsoDate;
  kind?: EntryKind[];
  sort?: string;
}

type Values = Record<string, string | boolean | readonly string[] | undefined>;

/** Leaves out what is empty; `true` becomes 1. */
function build(path: string, values: Values = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    const text = value === true ? "1" : String(value || "");
    if (text) params.set(key, text);
  }
  const query = params.toString().replaceAll("%2C", ",");
  return withBasePath(path) + (query && `?${query}`);
}

/** The route for `router.push`, which adds the base path by itself. */
export function routeOf(url: string): string {
  return url.slice(withBasePath("").length);
}

export function groupUrl({ view, ...url }: GroupUrl): string {
  return build("/group/", {
    ...url,
    view: view === "expenses" ? undefined : view,
  });
}

/** The page below an entry, editor or settle overlay: the view with its filters. */
export function withoutOverlay(url: GroupUrl): GroupUrl {
  const { g, view, q, cat, by, from, to, kind, sort } = url;
  return { g, view, q, cat, by, from, to, kind, sort };
}

/** Null: the address names no valid group. Invalid parts are left out. */
export function parseGroupUrl(params: URLSearchParams): GroupUrl | null {
  const id = (key: string) => {
    const value = params.get(key) ?? "";
    return isUlid(value) ? value : undefined;
  };
  const date = (key: string) => {
    const value = params.get(key) ?? "";
    return /^\d{4}-\d\d-\d\d$/.test(value) && !isNaN(Date.parse(value))
      ? value
      : undefined;
  };
  const list = <V extends string>(key: string, allowed: readonly V[]) => {
    const parts = (params.get(key) ?? "").split(",");
    const values = allowed.filter((value) => parts.includes(value));
    return values.length > 0 ? values : undefined;
  };
  const flag = (key: string) => params.get(key) === "1" || undefined;
  const text = (key: string) => params.get(key) || undefined;

  const g = id("g");
  if (!g) return null;
  return {
    g,
    view: list("view", VIEWS)?.[0],
    e: id("e"),
    edit: flag("edit"),
    new: flag("new"),
    copy: id("copy"),
    settle: flag("settle"),
    payee: id("payee"),
    payer: id("payer"),
    q: text("q"),
    cat: list("cat", CATEGORIES),
    by: id("by"),
    from: date("from"),
    to: date("to"),
    kind: list("kind", KINDS),
    sort: text("sort"),
  };
}

export function groupsUrl({
  create,
  newEntry,
  demo,
}: { create?: boolean; newEntry?: boolean; demo?: boolean } = {}): string {
  return build("/groups/", { create, new: newEntry, demo });
}

export function friendUrl(key?: string): string {
  return build("/friends/", { f: key });
}

export function activityUrl(): string {
  return build("/activity/");
}

export function settingsUrl(): string {
  return build("/settings/");
}

export function privacyUrl(): string {
  return build("/privacy/");
}

export function landingUrl(): string {
  return build("/");
}

export function loginUrl(
  mode: "signin" | "signup" | "forgot" = "signin",
  next?: string,
): string {
  return build("/login/", { mode, next });
}

/** An address inside this app, so nobody can send people elsewhere after signing in. */
export function safeNext(next: string | null): string {
  const own = "http://own.invalid";
  const root = withBasePath("/");
  const url = next && URL.canParse(next, own) ? new URL(next, own) : null;
  const inside =
    url?.origin === own &&
    url.pathname.startsWith(root) &&
    !url.pathname.startsWith("//") &&
    url.pathname !== root &&
    !url.pathname.startsWith(withBasePath("/login"));
  return inside ? url.pathname + url.search + url.hash : groupsUrl();
}

/** The page of the invite that waits in this tab. */
export function joinUrl(): string {
  return build("/join/");
}

/** Absolute, for sharing. The code is in the fragment, which never reaches a server. */
export function inviteUrl(code: string, spot?: MemberId): string {
  const hash = spot ? `${code}.${spot}` : code;
  return `${location.origin}${joinUrl()}#${hash}`;
}

export function parseInvite(
  hash: string,
): { code: string; spot: MemberId | null } | null {
  const [, code, spot = ""] = /^#?([\w-]{22})(?:\.(.*))?$/.exec(hash) ?? [];
  return code ? { code, spot: isUlid(spot) ? spot : null } : null;
}
