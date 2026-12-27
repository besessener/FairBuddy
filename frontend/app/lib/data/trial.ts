import type {
  ActivityChange,
  ApiClient,
  AppState,
  DeletedGroup,
  Entry,
  EntryActivity,
  EntryId,
  EntryResult,
  Faces,
  Group,
  GroupId,
  ImageId,
  MemberId,
  Mutation,
  NewEntry,
  NewMember,
  Page,
  PaymentDetails,
  Profile,
  Rule,
  RuleId,
  Ulid,
} from "../client";
import { now, todayUtc } from "../clock";
import {
  entryInput,
  membersOf,
  sameEntry,
  validateEntry,
} from "../domain/entry";
import { claimMember, removeMember } from "../domain/groups";
import { byAscii } from "../domain/ids";
import { LIMITS } from "../domain/limits";
import { renameNames } from "../domain/rename";
import { transfers } from "../domain/transfers";
import { ulid } from "../ulid";
import { entryChanges, groupChanges, withoutBefore } from "./activities";
import type { Database, StoreName, Transaction } from "./database";
import { dayAfter, sameTemplate } from "./recurring";
import { ApiError } from "./retry";
import {
  apply,
  countEntry,
  EMPTY_STATE,
  isoTime,
  me,
  newEntry,
  record,
  waitsForMe,
  withProfile,
} from "./rules";
import {
  checkDetails,
  Checker,
  checkGroup,
  checkId,
  checkPatch,
  checkProfile,
  checkSpot,
  clean,
  fail,
  invalid,
  limitReached,
  notFound,
} from "./trialChecks";
import {
  balancesOf,
  type DeletedEntryRow,
  type DeletedGroupRow,
  type GroupRow,
  type ImageRow,
  isActive,
  OpenGroup,
  purgeDate,
  type RuleRow,
} from "./trialGroup";
import {
  checkRule,
  createAllDue,
  createDue,
  goOn,
  newRule,
  putRule,
  rulesOf,
  withoutGoneIn,
} from "./trialRules";

const MAX_CHANGES = 100;
const MAX_HISTORY = 50;
const OVERLAP_MS = 10_000;
const HOUR_MS = 3_600_000;

interface PaymentRow {
  details: PaymentDetails;
  /** Methods that held a value at any time. */
  ever: (keyof PaymentDetails)[];
}

/** What the demo knows about its people. */
export interface TrialOptions {
  payment?: Record<MemberId, PaymentDetails>;
}

export interface TrialClient extends ApiClient {
  /** A picture itself, for moving it to an account. */
  getImage(image: ImageId): Promise<Blob | null>;
  /** Whether the account has got my profile from here, but not yet the photo. */
  isPhotoDue(): Promise<boolean>;
  setPhotoDue(isDue: boolean): Promise<void>;
  /** Deletes everything, unless a group has changed since it had the revision given here. */
  clear(revisions: Record<GroupId, number>): Promise<boolean>;
  /** Frees the addresses of pictures. */
  close(): void;
}

const NO_DETAILS: PaymentDetails = { paypal: null, bank: null, other: null };

function cursorOf({ date, id }: Entry): string {
  return `${date}_${id}`;
}

function pageOf<V>(
  items: V[],
  limit: number,
  cursor: (item: V) => string,
): Page<V> {
  const page = items.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page,
    next: items.length > limit && last ? cursor(last) : null,
  };
}

const GROUP_STORES: StoreName[] = [
  "kv",
  "groups",
  "entries",
  "trash",
  "rules",
  "activity",
  "images",
];
const ALL_STORES: StoreName[] = [...GROUP_STORES, "payment"];

async function removeEverything(transaction: Transaction): Promise<void> {
  for (const store of ALL_STORES) {
    for (const { key } of await transaction.rows(store)) {
      transaction.remove(store, key);
    }
  }
}

/** The whole API for one person, on this device. It follows the rules of the server and saves with `apply`. */
export function createTrialApi(
  database: Database,
  { payment = {} }: TrialOptions = {},
): TrialClient {
  const urls = new Map<ImageId, string>();

  async function imageUrl(
    transaction: Transaction,
    image: ImageId,
  ): Promise<string | null> {
    const known = urls.get(image);
    if (known) return known;
    const row = await transaction.get<ImageRow>("images", image);
    if (!row) return null;
    const url = URL.createObjectURL(
      new Blob([row.jpeg], { type: "image/jpeg" }),
    );
    urls.set(image, url);
    return url;
  }

  async function shown(transaction: Transaction, group: Group): Promise<Group> {
    if (!group.imageId) return group;
    return { ...group, imageUrl: await imageUrl(transaction, group.imageId) };
  }

  const profileOf = async (transaction: Transaction) =>
    (await transaction.get<Profile>("kv", "profile")) ?? null;

  async function openGroup(
    transaction: Transaction,
    id: GroupId,
  ): Promise<OpenGroup> {
    const row = await transaction.get<GroupRow>("groups", id);
    if (!row) throw notFound();
    return new OpenGroup(transaction, row);
  }

  /** Runs a change of one group. What it returns is read after the group was saved. */
  function edit<R>(
    id: GroupId,
    run: (
      open: OpenGroup,
      transaction: Transaction,
      profile: Profile | null,
    ) => Promise<() => R | Promise<R>>,
  ): Promise<R> {
    return database.transact(GROUP_STORES, async (transaction) => {
      const open = await openGroup(transaction, id);
      const before = open.group;
      const result = await run(open, transaction, await profileOf(transaction));
      if (open.group !== before) open.save();
      return result();
    });
  }

  function editSettings(
    id: GroupId,
    run: (
      open: OpenGroup,
      transaction: Transaction,
      profile: Profile | null,
    ) => Promise<void>,
  ): Promise<Group> {
    return edit(id, async (open, transaction, profile) => {
      await run(open, transaction, profile);
      return () => shown(transaction, open.group);
    });
  }

  /** `run` returns the entry as it is afterwards. */
  function editEntry(
    id: GroupId,
    entry: EntryId,
    run: (
      open: OpenGroup,
      held: Entry,
      transaction: Transaction,
    ) => Promise<Entry>,
  ): Promise<EntryResult> {
    return edit(id, async (open, transaction) => {
      const held = await open.liveOrDeleted(entry);
      if (!held) throw notFound();
      const after = await run(open, held, transaction);
      if (after !== held) open.putEntry(after);
      return () => open.result(after);
    });
  }

  function checkEntry(
    entry: NewEntry,
    group: Group,
    stored: Entry | null,
    prefix = "",
  ): void {
    const errors = validateEntry(entry, group, stored, todayUtc());
    if (errors.length === 0) return;
    throw invalid(
      errors.map(({ path, code }) => ({ path: prefix + path, code })),
    );
  }

  function checkNewEntry(entry: NewEntry, group: Group, prefix?: string): void {
    const { baseCurrency = group.currency } = entry;
    if (baseCurrency !== group.currency) throw fail(409, "currency_locked");
    checkEntry(entry, group, null, prefix);
  }

  function conflict(status: ApiError["code"], current: Entry | Group | Rule) {
    return new ApiError(409, status, { current });
  }

  async function checkImage(
    transaction: Transaction,
    image: ImageId,
  ): Promise<void> {
    const row = await transaction.get<ImageRow>("images", image);
    if (!row) throw fail(409, "image_missing");
    const [a, b, c] = new Uint8Array(row.jpeg);
    if (a !== 0xff || b !== 0xd8 || c !== 0xff) {
      throw invalid([{ path: "imageId", code: "format" }]);
    }
  }

  function dropImage(transaction: Transaction, image: ImageId | null): void {
    if (!image) return;
    transaction.remove("images", image);
    const url = urls.get(image);
    if (url) URL.revokeObjectURL(url);
    urls.delete(image);
  }

  async function purgeEntry(
    open: OpenGroup,
    transaction: Transaction,
    { entry }: DeletedEntryRow,
  ): Promise<void> {
    open.use(entry, null);
    dropImage(transaction, entry.imageId);
    transaction.remove("trash", [open.id, entry.id]);
    open.group = { ...open.group };
  }

  async function purgeGroup(
    transaction: Transaction,
    group: Group,
  ): Promise<void> {
    const live = await transaction.all<Entry>("entries", group.id);
    const deleted = await transaction.all<DeletedEntryRow>("trash", group.id);
    const entries = [...live, ...deleted.map(({ entry }) => entry)];
    entries.forEach(({ imageId }) => dropImage(transaction, imageId));
    dropImage(transaction, group.imageId);
    for (const store of ["entries", "trash", "rules", "activity"] as const) {
      transaction.removeAll(store, group.id);
    }
    transaction.remove("groups", group.id);
    transaction.remove("trash", group.id);
  }

  async function deletedGroups(
    transaction: Transaction,
  ): Promise<DeletedGroupRow[]> {
    const rows = await transaction.all<DeletedGroupRow | DeletedEntryRow>(
      "trash",
    );
    return rows.filter((row) => "group" in row);
  }

  async function groupsByIds(
    transaction: Transaction,
    members: NewMember[],
  ): Promise<AppState["groups"]> {
    const groups: AppState["groups"] = {};
    for (const { known } of members) {
      if (!known) continue;
      const row = await transaction.get<GroupRow>("groups", known.groupId);
      if (row) groups[known.groupId] = row.group;
    }
    return groups;
  }

  async function listEntries(
    transaction: Transaction,
    group: GroupId,
    { from = "", to = "~", before = "~", limit = 50 },
  ): Promise<Page<Entry>> {
    const entries = await transaction.all<Entry>("entries", group);
    const found = entries
      .filter(
        (entry) =>
          entry.date >= from && entry.date <= to && cursorOf(entry) < before,
      )
      .sort((a, b) => byAscii(cursorOf(b), cursorOf(a)));
    return pageOf(found, limit, cursorOf);
  }

  /** What has happened since the caller looked, or null when that is too much to tell. */
  async function changesSince(
    transaction: Transaction,
    group: GroupId,
    since: Ulid,
  ) {
    const all = await transaction.all<EntryActivity>("activity", group);
    const last = all.find(({ id }) => id === since);
    if (!last) return null;
    const start = isoTime(Date.parse(last.at) - OVERLAP_MS);
    const news = all.filter(({ at }) => at >= start);
    const isImport = news.some(
      ({ id, type }) => type === "entries.imported" && id > since,
    );
    if (news.length > MAX_CHANGES || isImport) return null;
    const ids = new Set(news.flatMap(({ entry }) => entry?.id ?? []));
    const entries: Entry[] = [];
    const removed: EntryId[] = [];
    for (const id of ids) {
      const entry = await transaction.get<Entry>("entries", [group, id]);
      if (entry) entries.push(entry);
      else removed.push(id);
    }
    return { entries, removed };
  }

  function listActivities(
    records: EntryActivity[],
    { before = "~", limit = 30 },
  ) {
    const found = records
      .filter(({ id }) => id < before)
      .sort((a, b) => byAscii(b.id, a.id));
    return pageOf(found.map(withoutBefore), limit, ({ id }) => id);
  }

  async function readPayment(transaction: Transaction): Promise<PaymentRow> {
    const row = await transaction.get<PaymentRow>("payment", "me");
    return row ?? { details: NO_DETAILS, ever: [] };
  }

  /** Everything a rule changes in its group besides the entries. */
  function countRule(open: OpenGroup, by: number): void {
    const { group } = open;
    open.group = {
      ...record(group, isoTime(now())),
      ruleCount: group.ruleCount + by,
      version: group.version + 1,
    };
  }

  function mutation<K extends Mutation["kind"]>(kind: K, scope: GroupId) {
    return { id: ulid(), scope, kind, groupId: scope };
  }

  const needsAccount = () => Promise.reject(fail(403, "account_needed"));

  return {
    kind: "trial",

    getHome: () =>
      database.transact(GROUP_STORES, async (transaction) => {
        const today = todayUtc();
        const deleted = await deletedGroups(transaction);
        for (const { group, purgeAt } of deleted) {
          if (purgeAt < today) await purgeGroup(transaction, group);
        }
        const groups: Group[] = [];
        for (const row of await transaction.all<GroupRow>("groups")) {
          const open = new OpenGroup(transaction, row);
          const trash = await transaction.all<DeletedEntryRow>(
            "trash",
            open.id,
          );
          for (const old of trash.filter(({ purgeAt }) => purgeAt < today)) {
            await purgeEntry(open, transaction, old);
          }
          await createAllDue(open, transaction);
          if (open.group !== row.group) open.save();
          groups.push(await shown(transaction, open.group));
        }
        return {
          profile: await profileOf(transaction),
          groups,
          deletedGroups: deleted
            .filter(({ purgeAt }) => purgeAt >= today)
            .map(({ group, purgeAt }): DeletedGroup => {
              const { id, name, emoji, color } = group;
              return { id, name, emoji, color, purgeAt };
            }),
        };
      }),

    putProfile: async (input) => {
      const checked = checkProfile(input);
      return saveProfile(async (old) => ({
        ...checked,
        imageId: old?.imageId ?? null,
      }));
    },

    uploadProfileImage: (jpeg) => keepImage(jpeg, LIMITS.faceBytes),
    setProfileImage: (image) =>
      editMyImage(async (transaction) => {
        await checkImage(transaction, image);
        return image;
      }),
    deleteProfileImage: () => editMyImage(async () => null),

    getFaces: (images) =>
      database.transact<Faces>(["kv", "images"], async (transaction) => {
        // Nobody else here has an account, and so a photo.
        const mine = (await profileOf(transaction))?.imageId;
        const url =
          mine && images.includes(mine) && (await imageUrl(transaction, mine));
        return {
          urls: url ? { [mine]: url } : {},
          expiresAt: isoTime(now() + HOUR_MS),
        };
      }),

    isPhotoDue: () =>
      database.transact(
        ["kv"],
        async (transaction) =>
          (await transaction.get("kv", "photoDue")) === true,
      ),
    setPhotoDue: (isDue) =>
      database.transact(["kv"], async (transaction) =>
        transaction.put("kv", "photoDue", isDue),
      ),

    deleteAccount: () => database.transact(ALL_STORES, removeEverything),

    clear: (revisions) =>
      database.transact(ALL_STORES, async (transaction) => {
        const rows = await transaction.all<GroupRow>("groups");
        const isSame = rows.every(
          ({ group }) => revisions[group.id] === group.revision,
        );
        if (isSame) await removeEverything(transaction);
        return isSame;
      }),

    getMyPaymentDetails: () =>
      database.transact(
        ["payment"],
        async (transaction) => (await readPayment(transaction)).details,
      ),

    putMyPaymentDetails: (input) =>
      database.transact(["payment"], async (transaction) => {
        const checked = checkDetails(input);
        const row = await readPayment(transaction);
        const ever = new Set(row.ever);
        const updatedAt = isoTime(now());
        const next = <V extends object>(
          method: keyof PaymentDetails,
          value: V | null,
        ) => {
          const old = row.details[method];
          if (!value) return null;
          const isSame =
            old !== null &&
            Object.entries(value).every(
              ([field, text]) => old[field as keyof typeof old] === text,
            );
          if (isSame) return old;
          const changed = ever.has(method);
          ever.add(method);
          return { ...value, updatedAt, changed };
        };
        const details = {
          paypal: next("paypal", checked.paypal),
          bank: next("bank", checked.bank),
          other: next("other", checked.other),
        } as PaymentDetails;
        transaction.put("payment", "me", { details, ever: [...ever] });
        return details;
      }),

    savePush: needsAccount,
    removePushes: needsAccount,

    createGroup: (input) =>
      database.transact(GROUP_STORES, async (transaction) => {
        const existing = await transaction.get<GroupRow>("groups", input.id);
        if (existing) return shown(transaction, existing.group);
        if (await transaction.get("trash", input.id)) {
          throw fail(409, "id_taken");
        }
        const profile = await profileOf(transaction);
        if (!profile) throw fail(409, "profile_required");

        const groups = await groupsByIds(transaction, input.members);
        const checked = checkGroup(input, groups);
        const count = (await transaction.all("groups")).length;
        if (count >= LIMITS.groups) throw limitReached("groups");

        const id = ulid();
        const { groups: made } = apply(
          { profile, groups, deletedGroups: [], entries: {} },
          { id, scope: input.id, kind: "group.create", group: checked },
        );
        const open = new OpenGroup(transaction, {
          group: made[input.id] as Group,
          uses: {},
        });
        open.tell(id, "group.created", me(open.group));
        open.save();
        return open.group;
      }),

    getGroup: (id, { entries, known, since } = {}) =>
      edit(id, async (open, transaction) => {
        await createAllDue(open, transaction);
        return async () => {
          const { group } = open;
          if (known !== undefined && known === group.revision) return null;
          return {
            group: await shown(transaction, group),
            transfers: transfers(balancesOf(group).members),
            page:
              entries === undefined
                ? null
                : await listEntries(transaction, id, { limit: entries }),
            changes: since ? await changesSince(transaction, id, since) : null,
          };
        };
      }),

    updateGroup: (id, patch) =>
      editSettings(id, async (open) => {
        const { group } = open;
        const checked = checkPatch(patch, group);
        const changes = groupChanges(group, { ...group, ...checked });
        if (changes.length === 0) return;
        if (patch.version !== group.version) {
          throw conflict("version_conflict", group);
        }
        const isUsed = group.entryCount > 0 || group.ruleCount > 0;
        if (changes.some(({ field }) => field === "currency") && isUsed) {
          throw fail(409, "currency_locked");
        }
        const change = {
          ...mutation("group.update", id),
          patch: { ...checked, version: patch.version },
        };
        open.change(null, change);
        open.tell(change.id, "group.updated", me(group), { changes });
      }),

    deleteGroup: (id, version) =>
      database.transact(GROUP_STORES, async (transaction) => {
        if (await transaction.get("trash", id)) return;
        const open = await openGroup(transaction, id);
        if (open.group.version !== version) {
          throw conflict("version_conflict", open.group);
        }
        open.group = record(open.group, isoTime(now()));
        open.tell(ulid(), "group.deleted", me(open.group));
        const row: DeletedGroupRow = { ...open.row(), purgeAt: purgeDate() };
        transaction.put("trash", id, row);
        transaction.remove("groups", id);
      }),

    restoreGroup: (id) =>
      database.transact(GROUP_STORES, async (transaction) => {
        const row = await transaction.get<DeletedGroupRow>("trash", id);
        if (!row) {
          const open = await openGroup(transaction, id);
          return shown(transaction, open.group);
        }
        const open = new OpenGroup(transaction, row);
        open.group = record(open.group, isoTime(now()));
        open.tell(ulid(), "group.restored", me(open.group));
        open.save();
        transaction.remove("trash", id);
        return shown(transaction, open.group);
      }),

    updateGroupLink: (id, patch) =>
      edit(id, async (open) => {
        open.change(null, { ...mutation("group.link", id), patch });
        return () => undefined;
      }),

    uploadImage: (_group, jpeg) => keepImage(jpeg, LIMITS.imageBytes),

    getImage: (image) =>
      database.transact(["images"], async (transaction) => {
        const row = await transaction.get<ImageRow>("images", image);
        return row ? new Blob([row.jpeg], { type: "image/jpeg" }) : null;
      }),

    getImageUrl: (_group, image) =>
      database.transact(["images"], async (transaction) => {
        const url = await imageUrl(transaction, image);
        if (!url) throw notFound();
        return { url, expiresAt: isoTime(now() + HOUR_MS) };
      }),

    setGroupImage: (id, image) =>
      editSettings(id, async (open, transaction) => {
        const old = open.group.imageId;
        if (old === image) return;
        await checkImage(transaction, image);
        setImage(open, image);
        dropImage(transaction, old);
      }),

    deleteGroupImage: (id) =>
      editSettings(id, async (open, transaction) => {
        const old = open.group.imageId;
        if (!old) return;
        setImage(open, null);
        dropImage(transaction, old);
      }),

    addMember: (id, member) =>
      editSettings(id, async (open, transaction) => {
        const { members } = open.group;
        if (members.some((other) => other.id === member.id)) return;
        const checker = new Checker();
        const groups = await groupsByIds(transaction, [member]);
        const checked = checkSpot(checker, member, "", groups);
        checker.done();
        const isFull =
          members.length >= LIMITS.spots ||
          members.filter(isActive).length >= LIMITS.activeMembers;
        if (isFull) throw limitReached("members");
        const change = { ...mutation("member.add", id), member: checked };
        const state: AppState = {
          profile: null,
          deletedGroups: [],
          entries: {},
          groups: { ...groups, [id]: open.group },
        };
        const actor = me(open.group);
        open.group = apply(state, change).groups[id] as Group;
        const { name } = checked;
        open.tell(change.id, "member.added", actor, {
          member: { id: member.id, name },
        });
      }),

    renameMember: (id, member, input) =>
      editSettings(id, async (open) => {
        const spot = open.group.members.find((other) => other.id === member);
        if (!spot) throw notFound();
        if (spot.account && member !== open.group.me) {
          throw fail(403, "not_yours");
        }
        const checker = new Checker();
        const name = checker.text("name", "name", input);
        checker.done();
        if (name === spot.name) return;
        const actor = me(open.group);
        const change = {
          ...mutation("member.rename", id),
          memberId: member,
          name,
        };
        open.change(null, change);
        open.tell(change.id, "member.renamed", actor, {
          member: { id: member, name },
          changes: [{ field: "name", from: spot.name, to: name }],
        });
      }),

    removeMember: (id, member) =>
      database.transact(GROUP_STORES, async (transaction) => {
        const open = await openGroup(transaction, id);
        const { group } = open;
        if (member === group.me) {
          // Nobody else has an account on this device, so nobody is left who could see the group.
          await purgeGroup(transaction, group);
          return null;
        }
        const spot = group.members.find((other) => other.id === member);
        const inRule = (await rulesOf(transaction, id)).some(({ rule }) =>
          membersOf(rule.template).includes(member),
        );
        const next = removeMember(group, member, inRule);
        if (!spot || (next === group && spot.archived)) {
          return shown(transaction, group);
        }
        if (next === group) throw fail(409, "spot_in_use");
        open.group = { ...record(next, isoTime(now())) };
        const { name } = spot;
        open.tell(ulid(), "member.removed", me(group), {
          member: { id: member, name },
        });
        open.save();
        return shown(transaction, open.group);
      }),

    claimMember: (id, member) =>
      editSettings(id, async (open, transaction) => {
        const { group } = open;
        if (member === group.me) return;
        const find = (wanted: MemberId) =>
          group.members.find((other) => other.id === wanted);
        const spot = find(member);
        if (!spot) throw notFound();
        if (spot.account) throw fail(409, "spot_taken");
        const rows = (await rulesOf(transaction, id)).filter(({ rule }) =>
          membersOf(rule.template).includes(group.me),
        );
        const namesBoth = rows.some(({ rule }) =>
          membersOf(rule.template).includes(member),
        );
        if (find(group.me)?.used || namesBoth) throw fail(409, "spot_in_use");
        for (const row of rows) {
          const { rule } = row;
          const template = renameNames(rule.template, (old) =>
            old === group.me ? member : old,
          );
          const version = rule.version + 1;
          putRule(transaction, {
            ...row,
            rule: { ...rule, version, template },
          });
        }
        open.group = record(claimMember(group, member), isoTime(now()));
        const actor = { id: member, name: spot.name };
        open.tell(ulid(), "member.joined", actor, { member: actor });
      }),

    getMemberPaymentDetails: (id, member) =>
      edit(id, async ({ group }) => {
        const find = (wanted: MemberId) =>
          group.members.find((other) => other.id === wanted);
        const spot = find(member);
        if (!spot) throw notFound();
        const mine = find(group.me)?.balance ?? 0;
        if (mine >= 0 || spot.balance <= 0) throw fail(403, "not_owing");
        return () => payment[member] ?? NO_DETAILS;
      }),

    getInvite: needsAccount,
    previewInvite: needsAccount,
    openInvite: needsAccount,
    joinInvite: needsAccount,

    getAccess: needsAccount,
    askForAccess: needsAccount,
    getAccessRequest: needsAccount,
    allowAccess: needsAccount,

    listEntries: (id, query) =>
      edit(id, async (_open, transaction) => {
        const page = await listEntries(transaction, id, query);
        return () => page;
      }),

    createEntry: (id, input) =>
      edit(id, async (open) => {
        const stored = await open.liveOrDeleted(input.id);
        if (stored) return () => open.result(stored);
        const entry = clean(input);
        checkId(entry.id);
        checkNewEntry(entry, open.group);
        if (open.group.entryCount >= LIMITS.entries) {
          throw limitReached("entries");
        }
        const change = { ...mutation("entry.create", id), entry };
        const made = open.change(null, change) as Entry;
        open.use(null, made);
        open.putEntry(made);
        open.tell(change.id, "entry.created", me(open.group), { entry: made });
        return () => open.result(made);
      }),

    importEntries: (id, inputs) =>
      edit(id, async (open) => {
        if (inputs.length === 0 || inputs.length > LIMITS.importBatch) {
          throw invalid([{ path: "entries", code: "length" }]);
        }
        const fresh: Entry[] = [];
        const at = isoTime(now());
        const { group } = open;
        for (const [index, input] of inputs.entries()) {
          const isKnown =
            (await open.liveOrDeleted(input.id)) !== undefined ||
            fresh.some((entry) => entry.id === input.id);
          if (isKnown) continue;
          const entry = clean(input);
          checkId(entry.id, `entries.${index}.`);
          checkNewEntry(entry, group, `entries.${index}.`);
          fresh.push(newEntry(entry, entry.id, group, at));
        }
        const created = fresh.length;
        if (group.entryCount + created > LIMITS.entries) {
          throw limitReached("entries");
        }
        for (const entry of fresh) {
          open.group = countEntry(open.group, null, entry);
          open.use(null, entry);
          open.putEntry(entry);
        }
        if (created > 0) {
          open.group = record(open.group, at);
          open.tell(ulid(), "entries.imported", me(group), { count: created });
        }
        const skipped = inputs.length - created;
        return () => ({ created, skipped, balances: balancesOf(open.group) });
      }),

    getEntry: (id, entryId) =>
      edit(id, async (open, transaction) => {
        const entry = await open.liveOrDeleted(entryId);
        if (!entry) throw notFound();
        const all = await transaction.all<EntryActivity>("activity", id);
        const history = all
          .filter((told) => told.entry?.id === entryId)
          .reverse()
          .slice(0, MAX_HISTORY);
        return () => ({ entry, history });
      }),

    updateEntry: (id, entryId, { version, ...input }) =>
      editEntry(id, entryId, async (open, held) => {
        if (held.deletedAt) throw conflict("entry_deleted", held);
        const update = clean(entryInput(input));
        if (sameEntry(held, update)) return held;
        if (version !== held.version) throw conflict("version_conflict", held);
        checkEntry({ ...update, id: entryId }, open.group, held);
        const change = {
          ...mutation("entry.update", id),
          entryId,
          update: { ...update, version },
        };
        const after = open.change(null, change, held) as Entry;
        open.use(held, after);
        open.tell(change.id, "entry.updated", me(open.group), {
          entry: after,
          before: entryInput(held),
          changes: entryChanges(held, after),
        });
        return after;
      }),

    deleteEntry: (id, entryId, version) =>
      editEntry(id, entryId, async (open, held) => {
        if (held.deletedAt) return held;
        if (version !== held.version) throw conflict("version_conflict", held);
        const change = { ...mutation("entry.delete", id), entryId, version };
        open.change(null, change, held);
        open.tell(change.id, "entry.deleted", me(open.group), {
          entry: held,
          before: entryInput(held),
          // Not received, so whoever paid has to know.
          changes: waitsForMe(held, open.group.me)
            ? [{ field: "confirmed", from: false, to: null }]
            : [],
        });
        const deletedAt = isoTime(now());
        return {
          ...held,
          version: held.version + 1,
          updatedBy: me(open.group),
          updatedAt: deletedAt,
          deletedAt,
        };
      }),

    restoreEntry: (id, entryId) =>
      editEntry(id, entryId, async (open, held) => {
        if (!held.deletedAt) return held;
        if (held.baseCurrency !== open.group.currency) {
          throw fail(409, "currency_locked");
        }
        if (open.group.entryCount >= LIMITS.entries) {
          throw limitReached("entries");
        }
        const change = { ...mutation("entry.restore", id), entry: held };
        const restored = open.change(null, change) as Entry;
        open.tell(change.id, "entry.restored", me(open.group), {
          entry: restored,
        });
        return {
          ...restored,
          updatedBy: me(open.group),
          updatedAt: isoTime(now()),
        };
      }),

    confirmEntry: (id, entryId) =>
      editEntry(id, entryId, async (open, held) => {
        if (held.deletedAt) throw conflict("entry_deleted", held);
        const isMine =
          held.kind === "payment" &&
          held.split.mode === "exact" &&
          open.group.me in held.split.values;
        if (!isMine) throw fail(403, "not_yours");
        if (held.confirmed) return held;
        const change = { ...mutation("entry.confirm", id), entryId };
        const after = open.change(null, change, held) as Entry;
        open.tell(change.id, "entry.confirmed", me(open.group), {
          entry: after,
        });
        return after;
      }),

    setEntryImage: (id, entryId, image) =>
      editEntry(id, entryId, async (open, held, transaction) => {
        if (held.deletedAt) throw conflict("entry_deleted", held);
        if (held.imageId === image) return held;
        await checkImage(transaction, image);
        dropImage(transaction, held.imageId);
        return setEntryImage(open, held, image);
      }),

    deleteEntryImage: (id, entryId) =>
      editEntry(id, entryId, async (open, held, transaction) => {
        if (held.deletedAt) throw conflict("entry_deleted", held);
        if (!held.imageId) return held;
        dropImage(transaction, held.imageId);
        return setEntryImage(open, held, null);
      }),

    listRules: (id) =>
      edit(id, async ({ group }, transaction) => {
        const rows = await rulesOf(transaction, id);
        return () => rows.map((row) => withoutGoneIn(row, group).rule);
      }),

    createRule: (id, input) =>
      edit(id, async (open, transaction) => {
        const rows = await rulesOf(transaction, id);
        const known = rows.find(({ rule }) => rule.id === input.id);
        if (known) return () => ({ rule: known.rule, group: open.group });
        checkId(input.id);
        const template = checkRule(input, open.group, null);
        if (rows.length >= LIMITS.rules) throw limitReached("rules");
        let row = newRule(id, { ...input, template });
        countRule(open, 1);
        open.tell(ulid(), "rule.created", me(open.group), { rule: row.rule });
        // The day may already have begun where the caller is.
        const { next } = row.rule;
        if (next && next <= dayAfter(todayUtc())) {
          row = await createDue(open, transaction, row, next, me(open.group));
        }
        putRule(transaction, row);
        await createAllDue(open, transaction, input.id);
        return () => ruleResult(open, transaction, input.id);
      }),

    updateRule: (id, ruleId, { version, status, ...update }) =>
      edit(id, async (open, transaction) => {
        const saved = await transaction.get<RuleRow>("rules", [id, ruleId]);
        if (!saved) throw notFound();
        const row = withoutGoneIn(saved, open.group);
        const { rule: old } = row;
        const { every, start, end } = update;
        const rule = { ...update, id: ruleId };
        const template = checkRule(rule, open.group, old);
        const isSame =
          status === old.status &&
          every === old.every &&
          start === old.start &&
          end === old.end &&
          sameTemplate(template, old.template);
        if (isSame) return () => ({ rule: old, group: open.group });
        if (version !== old.version) throw conflict("version_conflict", old);
        const { next, from } = goOn(row, { every, start, end }, status);
        const changed: Rule = {
          id: ruleId,
          version: old.version + 1,
          every,
          start,
          end,
          next,
          status: next ? status : "ended",
          reason: null,
          template,
        };
        countRule(open, 0);
        open.tell(ulid(), "rule.updated", me(open.group), { rule: changed });
        putRule(transaction, { ...row, rule: changed, from });
        await createAllDue(open, transaction);
        return () => ruleResult(open, transaction, ruleId);
      }),

    deleteRule: (id, ruleId, version) =>
      editSettings(id, async (open, transaction) => {
        const row = await transaction.get<RuleRow>("rules", [id, ruleId]);
        if (!row) throw notFound();
        const { rule } = row;
        if (rule.version !== version) throw conflict("version_conflict", rule);
        transaction.remove("rules", [id, ruleId]);
        countRule(open, -1);
        open.tell(ulid(), "rule.deleted", me(open.group), { rule });
      }),

    listGroupActivity: (id, query) =>
      edit(id, async (_open, transaction) => {
        const all = await transaction.all<EntryActivity>("activity", id);
        return () => listActivities(all, query);
      }),

    listActivity: (query) =>
      database.transact(["groups", "activity"], async (transaction) => {
        const rows = await transaction.all<GroupRow>("groups");
        const live = new Set(rows.map(({ group }) => group.id));
        const all = await transaction.all<EntryActivity>("activity");
        return listActivities(
          all.filter(({ groupId }) => live.has(groupId)),
          query,
        );
      }),

    close: () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    },
  };

  // ------------------------------------------------------------------ steps

  /** Also in my groups. `edit` returns the profile as it is afterwards. */
  function saveProfile(
    edit: (old: Profile | null, transaction: Transaction) => Promise<Profile>,
  ): Promise<Profile> {
    const stores: StoreName[] = ["kv", "groups", "images"];
    return database.transact(stores, async (transaction) => {
      const old = await profileOf(transaction);
      const profile = await edit(old, transaction);
      const rows = await transaction.all<GroupRow>("groups");
      const groups = Object.fromEntries(
        rows.map(({ group }) => [group.id, group]),
      );
      const state = { ...EMPTY_STATE, profile: old, groups };
      const next = withProfile(state, profile);
      for (const { group, uses } of rows) {
        const after = next.groups[group.id];
        if (after === group) continue;
        transaction.put("groups", group.id, { group: after, uses });
      }
      transaction.put("kv", "profile", profile);
      return profile;
    });
  }

  function editMyImage(
    choose: (transaction: Transaction) => Promise<ImageId | null>,
  ): Promise<Profile> {
    return saveProfile(async (old, transaction) => {
      if (!old) throw fail(409, "profile_required");
      const imageId = await choose(transaction);
      if (old.imageId !== imageId) dropImage(transaction, old.imageId);
      return { ...old, imageId };
    });
  }

  async function keepImage(jpeg: Blob, most: number): Promise<ImageId> {
    if (jpeg.size > most) throw fail(413, "too_large");
    const id = ulid();
    const row: ImageRow = { jpeg: await jpeg.arrayBuffer() };
    await database.transact(["images"], async (transaction) =>
      transaction.put("images", id, row),
    );
    return id;
  }

  function setImage(open: OpenGroup, image: ImageId | null): void {
    const change = { ...mutation("group.image", open.id), blobId: image };
    const changes: ActivityChange[] = [
      { field: "image", from: null, to: null },
    ];
    open.change(null, change);
    open.tell(change.id, "group.updated", me(open.group), { changes });
  }

  function setEntryImage(
    open: OpenGroup,
    held: Entry,
    image: ImageId | null,
  ): Entry {
    const change = {
      ...mutation("entry.image", open.id),
      entryId: held.id,
      blobId: image,
    };
    const after = open.change(null, change, held) as Entry;
    open.tell(change.id, "entry.image", me(open.group), { entry: after });
    return after;
  }

  async function ruleResult(
    open: OpenGroup,
    transaction: Transaction,
    id: RuleId,
  ) {
    const row = await transaction.get<RuleRow>("rules", [open.id, id]);
    const { rule } = withoutGoneIn(row as RuleRow, open.group);
    return { rule, group: await shown(transaction, open.group) };
  }
}
