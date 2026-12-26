import type {
  ApiClient,
  ApiErrorCode,
  Entry,
  Group,
  GroupId,
  IsoTime,
  PaymentDetails,
  Rule,
} from "../client";
import { now } from "../clock";
import { byNewest, entryInput, sameEntry } from "../domain/entry";
import {
  type Backup,
  importBackup,
  isTooLarge,
  tooLarge,
} from "../export/backup";
import { detailsInput } from "../payments/details";
import { groupChanges } from "./activities";
import { sameRule, withoutGone } from "./recurring";
import { ApiError } from "./retry";
import { isoTime } from "./rules";
import type { TrialClient } from "./trial";

const PAGE = 200;
const MAX_ROUNDS = 5;

type Progress = (done: number, all: number) => void;

async function allEntries(client: ApiClient, id: GroupId): Promise<Entry[]> {
  const all: Entry[] = [];
  let before: string | undefined;
  do {
    const page = await client.listEntries(id, { before, limit: PAGE });
    all.push(...page.items);
    before = page.next ?? undefined;
  } while (before);
  return all;
}

/** Newest first, as the app shows them. A rule that nobody is left for stays behind. */
function backupOf(
  group: Group,
  entries: Entry[],
  rules: Rule[],
): Backup["groups"][number] {
  const { id, name, emoji, color, currency, me, members, defaultSplit } = group;
  const spot = (member: Group["members"][number]) => ({
    id: member.id,
    name: member.name,
  });
  const mine = members.find((member) => member.id === me);
  return {
    group: {
      id,
      name,
      emoji,
      color,
      currency,
      me: { id: me, name: mine?.name ?? "" },
      members: members.filter((member) => member !== mine).map(spot),
    },
    defaultSplit,
    archived: members
      .filter((member) => member.archived && member !== mine)
      .map((member) => member.id),
    entries: entries
      .toSorted(byNewest)
      .map((entry) => ({ id: entry.id, ...entryInput(entry) })),
    rules: rules.flatMap((rule) => {
      const { id, every, start, end, next, status } = rule;
      const all = members.map((member) => member.id);
      const template = withoutGone(rule.template, all);
      if (next === null || status === "ended" || !template) return [];
      const paused = status === "paused";
      return [{ id, every, start, end, from: next, template, paused }];
    }),
  };
}

/** Everything in these groups except pictures, as it is on the server now. */
export async function exportGroups(
  client: ApiClient,
  ids?: GroupId[],
): Promise<Backup> {
  const { groups } = await client.getHome();
  const wanted = groups.filter(({ id }) => !ids || ids.includes(id));
  const backups: Backup["groups"] = [];
  for (const group of wanted) {
    const entries = await allEntries(client, group.id);
    backups.push(backupOf(group, entries, await client.listRules(group.id)));
  }
  return {
    format: "fairbuddy",
    version: 1,
    exportedAt: isoTime(now()),
    groups: backups,
  };
}

function isEmpty({ paypal, bank, other }: PaymentDetails): boolean {
  return !paypal && !bank && !other;
}

/**
 * Who I am and how I get paid, unless the account knows it already. An account that has a profile without a photo may
 * have chosen that, so it gets mine only when the profile came from here.
 */
async function moveMe(trial: TrialClient, account: ApiClient): Promise<void> {
  const { profile } = await account.getHome();
  const mine = (await trial.getHome()).profile;
  if (mine && !profile) {
    await account.putProfile(mine);
    await trial.setPhotoDue(true);
  }
  if (await trial.isPhotoDue()) {
    const image = profile?.imageId ? null : mine?.imageId;
    const jpeg = image && (await trial.getImage(image));
    if (jpeg) {
      await account.setProfileImage(await account.uploadProfileImage(jpeg));
    }
    await trial.setPhotoDue(false);
  }
  const details = await trial.getMyPaymentDetails();
  if (isEmpty(details)) return;
  if (isEmpty(await account.getMyPaymentDetails())) {
    await account.putMyPaymentDetails(detailsInput(details));
  }
}

type BackupGroup = Backup["groups"][number];

/** The name of a person changes apart from whether they are in the group. */
const nameOf = (id = "") => `name of ${id}`;

/** When each part of a group was last changed: a setting, a person, a rule or the photo of an entry. */
async function changeTimes(
  client: ApiClient,
  id: GroupId,
): Promise<Map<string, IsoTime>> {
  const times = new Map<string, IsoTime>();
  let before: string | undefined;
  do {
    const page = await client.listGroupActivity(id, { before, limit: 100 });
    for (const { at, type, changes, member, rule, entry } of page.items) {
      const parts = [rule?.id];
      if (type === "group.updated") parts.push(...changes.map((c) => c.field));
      if (type === "entry.image") parts.push(entry?.id);
      parts.push(type === "member.renamed" ? nameOf(member?.id) : member?.id);
      for (const part of parts) {
        if (part && !times.has(part)) times.set(part, at);
      }
    }
    before = page.next ?? undefined;
  } while (before);
  return times;
}

interface Compared {
  /** Whether what is here counts: nobody has set that part there, or it was changed here after that. */
  isNewer(part: string): boolean;
  /** Whether that part was ever changed here. What only the account knows has to stay. */
  isKnown(part: string): boolean;
}

async function compare(
  trial: TrialClient,
  account: ApiClient,
  id: GroupId,
): Promise<Compared> {
  const here = await changeTimes(trial, id);
  const there = await changeTimes(account, id);
  return {
    isNewer(part) {
      const set = there.get(part);
      return !set || (here.get(part) ?? "") > set;
    },
    isKnown: (part) => here.has(part),
  };
}

/** Null when it is refused with this code. */
async function unless<R>(
  code: ApiErrorCode,
  call: Promise<R>,
): Promise<R | null> {
  try {
    return await call;
  } catch (error) {
    if (error instanceof ApiError && error.code === code) return null;
    throw error;
  }
}

/** Whether what is there is only the copy, or older than what was done here. */
function isOutdated(there: Entry, here: Entry): boolean {
  return there.version === 1 || here.updatedAt > there.updatedAt;
}

/** What was deleted here after an unfinished move, and the settings. Has to be first: they can keep the currency locked. */
async function catchUp(
  trial: TrialClient,
  account: ApiClient,
  group: Group,
  { isNewer, isKnown }: Compared,
): Promise<void> {
  const { id, name, emoji, color, currency } = group;
  const entries = new Set((await allEntries(trial, id)).map((each) => each.id));
  for (const entry of await allEntries(account, id)) {
    if (entries.has(entry.id)) continue;
    const deleted = await unless("not_found", trial.getEntry(id, entry.id));
    if (deleted && isOutdated(entry, deleted.entry)) {
      await account.deleteEntry(id, entry.id, entry.version);
    }
  }
  const rules = new Set((await trial.listRules(id)).map((each) => each.id));
  for (const rule of await account.listRules(id)) {
    if (rules.has(rule.id) || !isKnown(rule.id)) continue;
    if (rule.version === 1 || isNewer(rule.id)) {
      await account.deleteRule(id, rule.id, rule.version);
    }
  }
  const view = await account.getGroup(id);
  if (!view) return;
  const { version, defaultSplit } = view.group;
  const wanted = { name, emoji, color, currency };
  const patch = Object.fromEntries(
    groupChanges(view.group, { ...wanted, defaultSplit })
      .filter(({ field }) => isNewer(field))
      .map(({ field, to }) => [field, to]),
  );
  if (Object.keys(patch).length > 0) {
    await account.updateGroup(id, { ...patch, version });
  }
}

/** Makes the group, or prepares the one that was moved half before. Returns what is left to import. */
async function prepare(
  trial: TrialClient,
  account: ApiClient,
  here: Group,
  backup: BackupGroup,
): Promise<BackupGroup> {
  const { id, me, members } = backup.group;
  // Whoever has deleted the half that was there gets it back, now with the rest.
  const there =
    (await unless("id_taken", account.createGroup(backup.group))) ??
    (await unless("not_found", account.restoreGroup(id)));
  // The half that was moved before is in another account.
  if (!there) throw new ApiError(409, "id_taken");
  const compared = await compare(trial, account, id);
  await catchUp(trial, account, here, compared);
  const known = new Set(there.members.map((member) => member.id));
  for (const member of [me, ...members]) {
    if (!known.has(member.id)) await account.addMember(id, member);
  }
  if (there.me !== me.id) {
    await unless("spot_in_use", account.claimMember(id, me.id));
  }
  return {
    ...backup,
    rules: backup.rules.filter((rule) => compared.isNewer(rule.id)),
    // `updateGroup` does these.
    archived: [],
    defaultSplit: { mode: "equal" },
  };
}

async function moveImage(
  trial: TrialClient,
  account: ApiClient,
  group: GroupId,
  image: string,
  attach: (image: string) => Promise<unknown>,
): Promise<void> {
  const jpeg = await trial.getImage(image);
  if (jpeg) await attach(await account.uploadImage(group, jpeg));
}

/** An import skips ids that exist, so what was edited here after an unfinished move is still old there. */
async function updateEntries(
  trial: TrialClient,
  account: ApiClient,
  id: GroupId,
  { isNewer }: Compared,
): Promise<void> {
  const there = new Map(
    (await allEntries(account, id)).map((entry) => [entry.id, entry]),
  );
  for (const entry of await allEntries(trial, id)) {
    // The list can lag a moment behind; asked for one by one, an entry that is missing is an error.
    const moved =
      there.get(entry.id) ?? (await account.getEntry(id, entry.id)).entry;
    if (!sameEntry(entry, moved) && isOutdated(moved, entry)) {
      const { version } = moved.deletedAt
        ? (await account.restoreEntry(id, entry.id)).entry
        : moved;
      const update = { ...entryInput(entry), version };
      await account.updateEntry(id, entry.id, update);
    }
    if (entry.imageId && isNewer(entry.id)) {
      await moveImage(trial, account, id, entry.imageId, (image) =>
        account.setEntryImage(id, entry.id, image),
      );
    } else if (moved.imageId && isNewer(entry.id)) {
      await account.deleteEntryImage(id, entry.id);
    }
  }
}

async function updateRules(
  trial: TrialClient,
  account: ApiClient,
  id: GroupId,
  { isNewer }: Compared,
): Promise<void> {
  const there = new Map(
    (await account.listRules(id)).map((rule) => [rule.id, rule]),
  );
  for (const rule of await trial.listRules(id)) {
    const moved = there.get(rule.id);
    if (!moved || sameRule(rule, moved)) continue;
    // Nobody has changed the first version there. It may still have to be paused, too.
    if (moved.version > 1 && !isNewer(rule.id)) continue;
    const { every, start, end, template } = rule;
    await account.updateRule(id, rule.id, {
      version: moved.version,
      every,
      start,
      end,
      status: rule.status === "paused" ? "paused" : "active",
      template,
    });
  }
}

/** Names, who has left, the default split, which follows every change of the people, and the photo. */
async function updateGroup(
  trial: TrialClient,
  account: ApiClient,
  { id, imageId, members, defaultSplit }: Group,
  { isNewer, isKnown }: Compared,
): Promise<void> {
  const view = await account.getGroup(id);
  if (!view) return;
  let there = view.group;
  for (const spot of there.members) {
    const isMe = spot.id === there.me;
    if (spot.account && !isMe) continue;
    const here = members.find((member) => member.id === spot.id);
    if (here && here.name !== spot.name && isNewer(nameOf(spot.id))) {
      there = await account.renameMember(id, spot.id, here.name);
    }
    const hasLeft = here ? here.archived : isKnown(spot.id);
    if (hasLeft && !spot.archived && !isMe) {
      // An entry that was added there can still need the spot.
      const next = account.removeMember(id, spot.id);
      there = (await unless("spot_in_use", next)) ?? there;
    }
  }
  const { version } = there;
  const isOther = groupChanges(there, { ...there, defaultSplit }).length > 0;
  if (isOther && isNewer("defaultSplit")) {
    await account.updateGroup(id, { version, defaultSplit });
  }
  if (imageId && isNewer("image")) {
    await moveImage(trial, account, id, imageId, (image) =>
      account.setGroupImage(id, image),
    );
  } else if (there.imageId && isNewer("image")) {
    await account.deleteGroupImage(id);
  }
}

/** What an import cannot do. Of two changes to the same thing, one here and one there, the later one counts. */
async function finishGroup(
  trial: TrialClient,
  account: ApiClient,
  group: Group,
): Promise<void> {
  const { id, pinned, archived } = group;
  const compared = await compare(trial, account, id);
  await updateEntries(trial, account, id, compared);
  await updateRules(trial, account, id, compared);
  await updateGroup(trial, account, group, compared);
  if (pinned || archived) {
    await account.updateGroupLink(id, { pinned, archived });
  }
}

/**
 * Copies the groups of the trial into an account and deletes them here once all of it has arrived. It can fail at
 * any point and be repeated: ids decide what is already there, and nothing is deleted before the end.
 */
export async function moveTrial(
  trial: TrialClient,
  account: ApiClient,
  onProgress: Progress,
): Promise<void> {
  await moveMe(trial, account);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const all = (await trial.getHome()).groups;
    const exported = await exportGroups(trial);
    const fitting = exported.groups.filter((each) => !isTooLarge(each));
    const groups = fitting.flatMap(
      ({ group }) => all.find(({ id }) => id === group.id) ?? [],
    );
    const backup: Backup = { ...exported, groups: [] };
    for (const [index, group] of groups.entries()) {
      const each = fitting[index] as BackupGroup;
      backup.groups.push(await prepare(trial, account, group, each));
    }
    await importBackup(account, backup, (done, all) =>
      onProgress(done, all + groups.length),
    );
    const steps = backup.groups.reduce(
      (sum, { entries, rules }) => sum + 1 + entries.length + rules.length,
      groups.length,
    );
    for (const [index, group] of groups.entries()) {
      await finishGroup(trial, account, group);
      onProgress(steps - groups.length + index + 1, steps);
    }
    if (fitting.length < exported.groups.length) throw tooLarge(exported);
    // Another tab may still be in the trial. What it has added in the meantime needs another round.
    const revisions = Object.fromEntries(
      groups.map(({ id, revision }) => [id, revision]),
    );
    if (await trial.clear(revisions)) return;
  }
  throw new ApiError(503, "busy");
}
