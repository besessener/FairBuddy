"use client";

import {
  startTransition,
  useDeferredValue,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import type {
  ApiClient,
  AppState,
  Entry,
  EntryId,
  EntryInput,
  Group,
  GroupId,
  GroupInput,
  GroupLinkPatch,
  GroupPatch,
  MemberId,
  NewEntry,
  NewMember,
  Profile,
  Ulid,
} from "../lib/client";
import type {
  Done,
  GroupStatus,
  HomeStatus,
  Mode,
  SyncStatus,
} from "../lib/data/app";
import { app } from "../lib/data/browser";
import {
  LOADING,
  type ResourceState,
  watchResource,
} from "../lib/data/resource";
import { ApiError } from "../lib/data/retry";
import { EMPTY_STATE } from "../lib/data/rules";
import type { Backup } from "../lib/export/backup";

export type { SyncStatus } from "../lib/data/app";
export type { QueueItem } from "../lib/data/queue";

// While a page is prerendered, and for the first moment in the browser, nothing is known.
const SERVER_SYNC: SyncStatus = {
  mode: "cloud",
  online: true,
  syncedAt: null,
  queue: [],
  storage: "ok",
};
const SERVER_HOME: HomeStatus = { status: "loading" };
const SERVER_GROUP: GroupStatus = {
  status: "loading",
  group: null,
  entries: [],
  complete: false,
};
const NO_GROUPS: Group[] = [];

const subscribe = (listener: () => void) =>
  app?.subscribe(listener) ?? (() => undefined);

function useApp<S>(get: (() => S) | undefined, server: S): S {
  return useSyncExternalStore(subscribe, get ?? (() => server), () => server);
}

export function useAppState<S>(selector: (state: AppState) => S): S {
  return selector(useApp(app?.getState, EMPTY_STATE));
}

/**
 * Still "loading" for a moment when the data is there. To draw everything at once would block a phone for a while; what
 * waits behind a deferred value React draws in short steps.
 */
function useSteps<S extends { status: string }>(now: S, loading: S): S {
  return useDeferredValue(now.status !== "loading") ? now : loading;
}

export function useHome(): HomeStatus & { retry: () => Promise<void> } {
  const { status } = useSteps(useApp(app?.getHome, SERVER_HOME), SERVER_HOME);
  return { status, retry: async () => app?.retryHome() };
}

/** What this device has of a group, without loading it. */
export function useHeldGroup(id: GroupId): GroupStatus {
  const get = app?.getGroup;
  return useApp(get && (() => get(id)), SERVER_GROUP);
}

/** Newest entries first. The group is kept up to date while it is on the screen. */
export function useGroup(id: GroupId): GroupStatus & { retry: () => void } {
  useEffect(() => app?.openGroup(id), [id]);
  const group = useSteps(useHeldGroup(id), SERVER_GROUP);
  return { ...group, retry: () => app?.retryGroup(id) };
}

/** For when a notification tells of something new in this group, however lately it was read. */
export function readNews(id: GroupId): void {
  app?.readNews(id);
}

export function useSync(): SyncStatus {
  return useApp(app?.getSync, SERVER_SYNC);
}

/** Like `useSync().mode`, but tells "nobody is signed in" from "cloud". */
export function useMode(): Mode {
  return useApp<Mode>(app?.getMode, "none");
}

/** After signing in: groups of the trial that can be moved to the account. */
export function useTrialGroups(): Group[] {
  return useApp(app?.getTrialGroups, NO_GROUPS);
}

/** For what is never kept: activity, history, rules, payment details, invites. */
export function useResource<R>(
  key: string,
  load: (client: ApiClient, signal: AbortSignal) => Promise<R>,
): ResourceState<R> & { reload: () => void } {
  const [shown, show] = useState<{ key: string; state: ResourceState<R> }>({
    key,
    state: LOADING,
  });
  const reload = useRef<(() => void) | null>(null);
  const run = useEffectEvent(load);

  useEffect(() => {
    if (!app) return;
    const watch = watchResource<R>(
      app,
      (client, signal) => run(client, signal),
      // Such a list can be long: as a transition it is drawn in short steps, and the page answers in between.
      (state) => startTransition(() => show({ key, state })),
    );
    reload.current = watch.reload;
    return watch.close;
  }, [key]);

  // Never what belongs to another key.
  const state = shown.key === key ? shown.state : LOADING;
  return { ...state, reload: () => reload.current?.() };
}

export interface Actions {
  putProfile(profile: Profile): Done;
  createGroup(group: GroupInput): Done;
  updateGroup(id: GroupId, patch: Omit<GroupPatch, "version">): Done;
  linkGroup(id: GroupId, patch: GroupLinkPatch): Done;
  setGroupImage(id: GroupId, jpeg: Blob | null): Done;
  addMember(id: GroupId, member: NewMember): Done;
  renameMember(id: GroupId, member: MemberId, name: string): Done;
  createEntry(id: GroupId, entry: NewEntry, photo?: Blob): Done;
  /** `version`: the one the person started from. What somebody else has changed since then becomes a conflict. */
  updateEntry(
    id: GroupId,
    entry: EntryId,
    input: EntryInput & { version?: number },
  ): Done;
  deleteEntries(id: GroupId, entries: EntryId[]): Done;
  restoreEntry(id: GroupId, entry: Entry): Done;
  confirmEntry(id: GroupId, entry: EntryId): Done;
  setEntryImage(id: GroupId, entry: EntryId, jpeg: Blob | null): Done;
  retry(queueItem: Ulid): void;
  discard(queueItem: Ulid): void;
  /** Update or delete again on top of the stored version; a deleted entry is restored first. */
  keepMine(queueItem: Ulid): void;
  /** Awaited calls: run, then refresh what they touched. Rejects with ApiError. */
  run<R>(
    call: (client: ApiClient) => Promise<R>,
    touches?: GroupId,
  ): Promise<R>;
  exportAll(ids?: GroupId[]): Promise<Backup>;
  moveTrialGroups(
    onProgress: (done: number, all: number) => void,
  ): Promise<void>;
  /** Also leaves the demo. */
  startTrial(): void;
  /** Deletes the trial and everything in it. */
  endTrial(): Promise<void>;
  /** Clears what this device holds of the account. */
  signedOut(): Promise<void>;

  // Small things that stay on the device. Null removes them.
  readDraft<D>(key: string): Promise<D | null>;
  writeDraft(key: string, draft: unknown): Promise<void>;
  /** Keeps the photo of a draft and returns its id. */
  keepPhoto(jpeg: Blob): Promise<Ulid>;
  readPhoto(id: Ulid): Promise<Blob | null>;
  /** Such as the last used group and currency. */
  readLast<V>(key: string): Promise<V | null>;
  writeLast(key: string, value: unknown): Promise<void>;
}

const LAST = "last.";

function actionsOf(): Actions {
  const get = () => {
    if (!app) throw new ApiError(401, "unauthorized");
    return app;
  };
  return {
    putProfile: (profile) => get().putProfile(profile),
    createGroup: (group) => get().createGroup(group),
    updateGroup: (id, patch) => get().updateGroup(id, patch),
    linkGroup: (id, patch) => get().linkGroup(id, patch),
    setGroupImage: (id, jpeg) => get().setGroupImage(id, jpeg),
    addMember: (id, member) => get().addMember(id, member),
    renameMember: (id, member, name) => get().renameMember(id, member, name),
    createEntry: (id, entry, photo) => get().createEntry(id, entry, photo),
    updateEntry: (id, entry, input) => get().updateEntry(id, entry, input),
    deleteEntries: (id, entries) => get().deleteEntries(id, entries),
    restoreEntry: (id, entry) => get().restoreEntry(id, entry),
    confirmEntry: (id, entry) => get().confirmEntry(id, entry),
    setEntryImage: (id, entry, jpeg) => get().setEntryImage(id, entry, jpeg),
    retry: (item) => get().retry(item),
    discard: (item) => get().discard(item),
    keepMine: (item) => get().keepMine(item),
    run: async (call, touches) => get().run(call, touches),
    exportAll: async (ids) => get().exportAll(ids),
    moveTrialGroups: async (onProgress) => get().moveTrialGroups(onProgress),
    startTrial: () => get().startTrial(),
    endTrial: async () => get().endTrial(),
    signedOut: async () => get().signedOut(),
    readDraft: async (key) => get().readLocal("drafts", key),
    writeDraft: async (key, draft) => get().writeLocal("drafts", key, draft),
    keepPhoto: async (jpeg) => get().keepImage(jpeg),
    readPhoto: async (id) => get().readImage(id),
    readLast: async (key) => get().readLocal("kv", LAST + key),
    writeLast: async (key, value) => get().writeLocal("kv", LAST + key, value),
  };
}

const actions = actionsOf();

/** Always the same object. */
export function useActions(): Actions {
  return actions;
}
