import type {
  ApiClient,
  Entry,
  Group,
  GroupId,
  PaymentDetails,
  PaymentDetailsInput,
  Rule,
} from "../client";
import { now } from "../clock";
import { entryInput, sameEntry } from "../domain/entry";
import { type Backup, importBackup } from "../export/backup";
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
    entries: entries.map((entry) => ({ id: entry.id, ...entryInput(entry) })),
    rules: rules.flatMap(({ id, every, start, end, next, status, template }) =>
      next === null || status === "ended"
        ? []
        : [
            {
              id,
              every,
              start,
              end,
              from: next,
              template,
              paused: status === "paused",
            },
          ],
    ),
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

function inputOf(details: PaymentDetails): PaymentDetailsInput {
  const { paypal, bank, other } = details;
  return {
    paypal: paypal && { handle: paypal.handle },
    bank: bank && { name: bank.name, iban: bank.iban, bic: bank.bic },
    other: other && { text: other.text },
  };
}

function isEmpty({ paypal, bank, other }: PaymentDetails): boolean {
  return !paypal && !bank && !other;
}

/** Who I am and how I get paid, unless the account knows it already. */
async function moveMe(trial: TrialClient, account: ApiClient): Promise<void> {
  const { profile } = await account.getHome();
  if (!profile) {
    const mine = (await trial.getHome()).profile;
    if (mine) await account.putProfile(mine);
  }
  const details = await trial.getMyPaymentDetails();
  if (isEmpty(details)) return;
  if (isEmpty(await account.getMyPaymentDetails())) {
    await account.putMyPaymentDetails(inputOf(details));
  }
}

/** A group that was moved half before can have new people by now. */
async function addMissingMembers(
  account: ApiClient,
  { group }: Backup["groups"][number],
): Promise<void> {
  const { members } = await account.createGroup(group);
  const known = new Set(members.map(({ id }) => id));
  for (const member of group.members) {
    if (!known.has(member.id)) await account.addMember(group.id, member);
  }
}

/**
 * Compares both sides and finishes what an import cannot do: it skips ids that exist, so what was edited or deleted
 * here after an unfinished move is still old there. Only entries nobody has touched there are changed.
 */
async function reconcile(
  trial: TrialClient,
  account: ApiClient,
  id: GroupId,
): Promise<{ here: Entry[]; there: Map<string, Entry> }> {
  const here = await allEntries(trial, id);
  const there = new Map(
    (await allEntries(account, id)).map((entry) => [entry.id, entry]),
  );
  for (const entry of here) {
    // The list can lag a moment behind; asked for one by one, an entry that is missing is an error.
    const moved =
      there.get(entry.id) ?? (await account.getEntry(id, entry.id)).entry;
    there.set(entry.id, moved);
    const { version } = moved;
    if (version > 1 || sameEntry(entry, moved)) continue;
    const update = { ...entryInput(entry), version };
    await account.updateEntry(id, entry.id, update);
  }
  const kept = new Set(here.map((entry) => entry.id));
  for (const [entry, { version }] of there) {
    if (kept.has(entry) || version > 1) continue;
    const isMine = await trial.getEntry(id, entry).then(
      () => true,
      () => false,
    );
    if (isMine) await account.deleteEntry(id, entry, version);
  }
  return { here, there };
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

async function finishGroup(
  trial: TrialClient,
  account: ApiClient,
  group: Group,
): Promise<void> {
  const { id, imageId, pinned, archived } = group;
  const { here, there } = await reconcile(trial, account, id);
  if (pinned || archived) {
    await account.updateGroupLink(id, { pinned, archived });
  }
  for (const entry of here) {
    if (!entry.imageId || there.get(entry.id)?.imageId) continue;
    await moveImage(trial, account, id, entry.imageId, (image) =>
      account.setEntryImage(id, entry.id, image),
    );
  }
  const view = await account.getGroup(id);
  if (imageId && view && !view.group.imageId) {
    await moveImage(trial, account, id, imageId, (image) =>
      account.setGroupImage(id, image),
    );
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
    const { groups } = await trial.getHome();
    const backup = await exportGroups(trial);
    for (const each of backup.groups) await addMissingMembers(account, each);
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
    // Another tab may still be in the trial. What it has added in the meantime needs another round.
    const revisions = Object.fromEntries(
      groups.map(({ id, revision }) => [id, revision]),
    );
    if (await trial.clear(revisions)) return;
  }
  throw new ApiError(503, "busy");
}
