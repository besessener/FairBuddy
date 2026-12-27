// The shapes of the API, types only. docs/api.md explains them, services/api/src/fairbuddy_api/schemas.py checks them
// on the server.

// ---------------------------------------------------------------- scalars

/** 26 characters, upper case Crockford base 32, made by the client. */
export type Ulid = string;
export type GroupId = Ulid;
export type MemberId = Ulid;
export type EntryId = Ulid;
export type RuleId = Ulid;
export type ActivityId = Ulid;
export type ImageId = Ulid;
/** 16 hex characters; the same person has a different id for every viewer. */
type PersonId = string;
/** ISO 4217, upper case, one of the codes in tests/vectors/currencies.json. */
export type CurrencyCode = string;
/** `YYYY-MM-DD` */
export type IsoDate = string;
/** `YYYY-MM-DDTHH:MM:SSZ` */
export type IsoTime = string;
/** Integer in the currency's smallest unit. Never a fraction. */
export type Minor = number;
/** Decimal string such as `0.040808`. */
export type RateString = string;

export type Color =
  "marigold" | "coral" | "rose" | "lilac" | "sky" | "mint" | "lime" | "sand";
export type Category =
  | "food"
  | "groceries"
  | "transport"
  | "lodging"
  | "activities"
  | "shopping"
  | "home"
  | "health"
  | "gifts"
  | "other";
export type EntryKind = "expense" | "refund" | "payment";
export type PaymentMethod = "paypal" | "bank" | "cash" | "other";
export type PerMember<T = Minor> = Record<MemberId, T>;

// ---------------------------------------------------------------- me

export interface Profile {
  name: string;
  emoji: string;
  color: Color;
  /** My photo. `putProfile` does not change it. */
  imageId: ImageId | null;
  /** Preselected for new groups. */
  currency: CurrencyCode;
  /** Person keys (see lib/people.ts) hidden from suggestions and the friends list. */
  hidden: string[];
}

interface DetailsMeta {
  updatedAt: IsoTime;
  /** True when this method ever held another value. Drives the "details changed" warning. */
  changed: boolean;
}
interface PaypalDetails {
  handle: string;
}
export interface BankDetails {
  name: string;
  /** Without spaces, upper case. */
  iban: string;
  bic: string | null;
}
interface OtherDetails {
  text: string;
}
export interface PaymentDetails {
  paypal: (PaypalDetails & DetailsMeta) | null;
  bank: (BankDetails & DetailsMeta) | null;
  other: (OtherDetails & DetailsMeta) | null;
}
export interface PaymentDetailsInput {
  paypal: PaypalDetails | null;
  bank: BankDetails | null;
  other: OtherDetails | null;
}

// ---------------------------------------------------------------- groups

export interface Member {
  id: MemberId;
  /** The name in this group; may differ from the profile name. */
  name: string;
  emoji: string | null;
  color: Color;
  /** The photo of the account; `getFaces` tells where it is. */
  imageId: ImageId | null;
  /** False: an open spot ("no account yet"). */
  account: boolean;
  owner: boolean;
  archived: boolean;
  /** Null for open spots. */
  personId: PersonId | null;
  /** In the group's currency. Positive: gets money back. */
  balance: Minor;
  /** Named in at least one entry, deleted ones included until they are purged. */
  used: boolean;
}

export type DefaultSplit =
  | { mode: "equal" }
  | { mode: "shares"; values: PerMember<number> }
  | { mode: "percent"; values: PerMember<number> };

export interface Group {
  id: GroupId;
  name: string;
  emoji: string;
  color: Color;
  imageId: ImageId | null;
  /** Signed, valid for one hour. Keep the first one per imageId for 50 minutes. */
  imageUrl: string | null;
  currency: CurrencyCode;
  defaultSplit: DefaultSplit;
  /** My own spot. */
  me: MemberId;
  /** In order of joining, archived spots included. */
  members: Member[];
  entryCount: number;
  ruleCount: number;
  /** Changes with settings, members and rules. Sent back when editing them. */
  version: number;
  /** Changes with everything. Sent back as `known`. */
  revision: number;
  activityCount: number;
  lastActivityAt: IsoTime;
  lastActivityId: ActivityId;
  /** Activity records of other people since I last looked. */
  unread: number;
  /** Payments to me that I have not confirmed yet. */
  toConfirm: number;
  /** Mine alone. */
  pinned: boolean;
  /** Mine alone. */
  archived: boolean;
  /** Mine alone: no notifications about this group. */
  muted: boolean;
  createdAt: IsoTime;
}

export interface DeletedGroup {
  id: GroupId;
  name: string;
  emoji: string;
  color: Color;
  purgeAt: IsoDate;
}

export interface Home {
  /** Null before the first sign-in is finished. */
  profile: Profile | null;
  groups: Group[];
  /** Only groups I own. */
  deletedGroups: DeletedGroup[];
}

/** Where the photos of people are. Those that I may not see or that are gone are missing. */
export interface Faces {
  urls: Record<ImageId, string>;
  /** After one hour. The photo behind an id never changes, so keep it by its id. */
  expiresAt: IsoTime;
}

export interface NewMember {
  id: MemberId;
  name: string;
  /** Adds the account behind a spot of a group we both are in. */
  known?: { groupId: GroupId; memberId: MemberId };
}
export interface GroupInput {
  id: GroupId;
  name: string;
  emoji: string;
  color: Color;
  currency: CurrencyCode;
  me: { id: MemberId; name: string };
  members: NewMember[];
}
export interface GroupPatch {
  version: number;
  name?: string;
  emoji?: string;
  color?: Color;
  /** Only while the group has no entries and no rules. */
  currency?: CurrencyCode;
  defaultSplit?: DefaultSplit;
}
export interface GroupLinkPatch {
  /** The `activityCount` that has just been shown. */
  seen?: number;
  pinned?: boolean;
  archived?: boolean;
  muted?: boolean;
}

/** One browser that gets notifications, as its push service describes it. */
export interface PushDevice {
  endpoint: string;
  p256dh: string;
  auth: string;
  language: "en" | "de";
}

export interface Transfer {
  from: MemberId;
  to: MemberId;
  amount: Minor;
}
export interface GroupView {
  group: Group;
  /** The authority's fewest payments. The interface shows its own identical result. */
  transfers: Transfer[];
  /** First page of entries when `entries` was asked for. */
  page: Page<Entry> | null;
  /** Answer to `known` and `since`. Null means: load the entries again. */
  changes: { entries: Entry[]; removed: EntryId[] } | null;
}

export interface Page<T> {
  items: T[];
  /** Pass as `before`. Null ends the list. */
  next: string | null;
}

// ---------------------------------------------------------------- entries

export interface Item {
  name: string;
  /** Line price, not price per unit. */
  price: Minor;
  /** Units per member. Empty: for everyone who takes part. */
  units: PerMember<number>;
}
export type Split =
  | { mode: "equal"; members: MemberId[] }
  /** Whole numbers 0 to 99. */
  | { mode: "shares"; values: PerMember<number> }
  /** Basis points, sum 10000. */
  | { mode: "percent"; values: PerMember<number> }
  /** In the entry's currency, sum equals `amount`. */
  | { mode: "exact"; values: PerMember }
  | { mode: "items"; members: MemberId[]; items: Item[] };
export type SplitMode = Split["mode"];

export interface EntryInput {
  kind: EntryKind;
  /** May be empty; the interface then shows the category. */
  title: string;
  /** Null exactly when kind is "payment". */
  category: Category | null;
  note: string;
  date: IsoDate;
  amount: Minor;
  currency: CurrencyCode;
  /** Main currency for one unit of `currency`. Null: same currency, or `baseAmount` typed by hand. */
  rate: RateString | null;
  /** In the group's currency. Equals `amount` for the same currency. */
  baseAmount: Minor;
  /** Who paid how much, in `currency`. Sum equals `amount`. */
  payers: PerMember;
  split: Split;
  /** Null unless kind is "payment". */
  method: PaymentMethod | null;
}
export interface NewEntry extends EntryInput {
  id: EntryId;
  /**
   * The group's main currency when the entry was made. If it has changed since, `baseAmount` means nothing any more
   * and the entry is refused with `currency_locked`. `useActions().createEntry` fills it in.
   */
  baseCurrency?: CurrencyCode;
}
interface EntryUpdate extends EntryInput {
  version: number;
}

export interface Actor {
  id: MemberId;
  /** The name at the time. */
  name: string;
}
export interface Entry extends EntryInput {
  id: EntryId;
  version: number;
  baseCurrency: CurrencyCode;
  /** In `baseCurrency`, sum equals `baseAmount`. */
  paid: PerMember;
  /** In `baseCurrency`, sum equals `baseAmount`. */
  shares: PerMember;
  /** Null unless kind is "payment". Never changes balances. */
  confirmed: boolean | null;
  ruleId: RuleId | null;
  imageId: ImageId | null;
  /** Null when a rule created it by itself. What comes with a new rule is made by whoever added the rule. */
  createdBy: Actor | null;
  createdAt: IsoTime;
  updatedBy: Actor | null;
  updatedAt: IsoTime;
  deletedAt: IsoTime | null;
}

interface Balances {
  revision: number;
  members: PerMember;
}
export interface EntryResult {
  entry: Entry;
  balances: Balances;
}
interface ImportResult {
  created: number;
  skipped: number;
  balances: Balances;
}
interface EntryDetail {
  entry: Entry;
  /** Newest 50. */
  history: EntryActivity[];
}
interface EntryQuery {
  from?: IsoDate;
  to?: IsoDate;
  before?: string;
  limit?: number;
}

// ---------------------------------------------------------------- rules

export type RuleInterval = "week" | "month" | "year";
export type RuleTemplate = Pick<
  EntryInput,
  "title" | "note" | "amount" | "payers" | "split"
> & {
  category: Category;
};
export interface Rule {
  id: RuleId;
  version: number;
  every: RuleInterval;
  start: IsoDate;
  end: IsoDate | null;
  /** Null once ended. */
  next: IsoDate | null;
  status: "active" | "paused" | "ended";
  reason: "payer_left" | "nobody_left" | null;
  template: RuleTemplate;
}
export interface RuleInput {
  id: RuleId;
  every: RuleInterval;
  start: IsoDate;
  end: IsoDate | null;
  /**
   * Skip occurrences before this date, at most 366 days back. Used when trial data moves to an account
   * and when Repeat is turned on for an entry that already exists.
   */
  from?: IsoDate;
  template: RuleTemplate;
}
export interface RuleUpdate {
  version: number;
  every: RuleInterval;
  start: IsoDate;
  end: IsoDate | null;
  status: "active" | "paused";
  template: RuleTemplate;
}
interface RuleResult {
  rule: Rule;
  group: Group;
}

// ---------------------------------------------------------------- activity

export type ActivityType =
  | "group.created"
  | "group.updated"
  | "group.deleted"
  | "group.restored"
  | "member.added"
  | "member.joined"
  | "member.renamed"
  | "member.left"
  | "member.removed"
  | "entry.created"
  | "entry.updated"
  | "entry.deleted"
  | "entry.restored"
  | "entry.confirmed"
  | "entry.image"
  | "entries.imported"
  | "rule.created"
  | "rule.updated"
  | "rule.deleted"
  | "rule.paused";
export interface ActivityChange {
  field:
    | "name"
    | "emoji"
    | "color"
    | "image"
    | "defaultSplit"
    | "title"
    | "amount"
    | "currency"
    | "date"
    | "category"
    | "kind"
    | "note"
    | "payers"
    | "split"
    /** From false to null: whoever should have got the payment deleted it before confirming it. */
    | "confirmed";
  /** Null for image, defaultSplit, note, payers and split. */
  from: string | number | boolean | null;
  to: string | number | boolean | null;
}
export interface Activity {
  id: ActivityId;
  at: IsoTime;
  groupId: GroupId;
  type: ActivityType;
  /** Null when a rule acted. */
  actor: Actor | null;
  entry: {
    id: EntryId;
    kind: EntryKind;
    title: string;
    category: Category | null;
    amount: Minor;
    currency: CurrencyCode;
    /** Both sides of a payment. Null for other kinds and in old records. */
    payer: Actor | null;
    payee: Actor | null;
  } | null;
  member: Actor | null;
  rule: {
    id: RuleId;
    title: string;
    category: Category;
    amount: Minor;
    currency: CurrencyCode;
  } | null;
  changes: ActivityChange[];
  /** Number of entries for "entries.imported". */
  count: number | null;
}
export interface EntryActivity extends Activity {
  /** The entry before this change, for "Bring back". */
  before: EntryInput | null;
}
interface ActivityQuery {
  before?: string;
  limit?: number;
}

// ---------------------------------------------------------------- invites

export interface Invite {
  code: string;
  expiresAt: IsoTime;
}
export interface InvitePreview {
  name: string;
  emoji: string;
  color: Color;
  invitedBy: string;
}
export interface InviteDetails extends InvitePreview {
  memberCount: number;
  spots: { id: MemberId; name: string }[];
  joinedGroupId: GroupId | null;
}
type JoinInput = { claim: MemberId } | { new: { id: MemberId; name: string } };
interface JoinResult {
  groupId: GroupId;
  memberId: MemberId;
}

// ---------------------------------------------------------------- access

/** Who may get an account. */
export interface Access {
  /** The most accounts there can be. Null: everybody may sign up. */
  limit: number | null;
  isFull: boolean;
}
/** Somebody without an invite, as they call themselves. */
export interface AccessRequest {
  email: string;
  name: string;
}
interface AllowResult {
  /** Whether a start password is on its way. Not to somebody who has an account already. */
  sent: boolean;
}

// ---------------------------------------------------------------- errors

export type ApiErrorCode =
  | "bad_json"
  | "unauthorized"
  | "owner_only"
  | "not_yours"
  | "not_owing"
  /** Payment details: that person has not opened the group yet. */
  | "not_opened"
  | "not_found"
  | "invite_invalid"
  | "version_conflict"
  | "entry_deleted"
  | "id_taken"
  | "profile_required"
  | "spot_taken"
  | "spot_in_use"
  | "already_member"
  | "currency_locked"
  | "limit_reached"
  /** Requests for access, today. */
  | "too_many"
  | "image_missing"
  | "account_deleted"
  | "too_large"
  | "invalid"
  | "throttled"
  | "busy"
  | "internal"
  /** Made by the client: no answer. */
  | "network"
  /** Made by the trial client: this needs an account. */
  | "account_needed";
export type FieldCode =
  | "required"
  | "unknown_field"
  | "type"
  | "range"
  | "length"
  | "characters"
  | "format"
  | "unknown_member"
  | "archived_member"
  | "payer_sum"
  | "exact_sum"
  | "percent_sum"
  | "weight_sum"
  | "item_sum"
  | "conversion_mismatch"
  | "payment_shape"
  | "known_person"
  | "iban_checksum"
  | "iban_length"
  | "iban_country"
  | "bic_required"
  | "groups"
  | "members"
  | "entries"
  | "rules";
export interface FieldError {
  path: string;
  code: FieldCode;
}
export interface ApiErrorBody {
  error: {
    code: ApiErrorCode;
    message: string;
    fields: FieldError[];
    /** The stored entry, group or rule for version_conflict and entry_deleted. */
    current: Entry | Group | Rule | null;
  };
}

// ---------------------------------------------------------------- client

/** Implemented by HttpApi and TrialApi. Rejects with ApiError (lib/data/retry.ts). */
export interface ApiClient {
  readonly kind: "cloud" | "trial";

  getHome(signal?: AbortSignal): Promise<Home>;
  putProfile(profile: Profile): Promise<Profile>;
  /** Asks for a form and uploads my photo with it. */
  uploadProfileImage(jpeg: Blob): Promise<ImageId>;
  setProfileImage(image: ImageId): Promise<Profile>;
  deleteProfileImage(): Promise<Profile>;
  /** Of people in my groups, and mine. At most `LIMITS.faces` at once. */
  getFaces(images: ImageId[], signal?: AbortSignal): Promise<Faces>;
  deleteAccount(): Promise<void>;
  getMyPaymentDetails(signal?: AbortSignal): Promise<PaymentDetails>;
  putMyPaymentDetails(details: PaymentDetailsInput): Promise<PaymentDetails>;
  savePush(device: PushDevice): Promise<void>;
  /** On all my devices. */
  removePushes(): Promise<void>;

  createGroup(group: GroupInput): Promise<Group>;
  /** Null when `known` is still the current revision. */
  getGroup(
    group: GroupId,
    query?: { entries?: number; known?: number; since?: ActivityId },
    signal?: AbortSignal,
  ): Promise<GroupView | null>;
  updateGroup(group: GroupId, patch: GroupPatch): Promise<Group>;
  deleteGroup(group: GroupId, version: number): Promise<void>;
  restoreGroup(group: GroupId): Promise<Group>;
  updateGroupLink(group: GroupId, patch: GroupLinkPatch): Promise<void>;
  /** requestUpload plus the upload itself. */
  uploadImage(group: GroupId, jpeg: Blob): Promise<ImageId>;
  getImageUrl(
    group: GroupId,
    image: ImageId,
    signal?: AbortSignal,
  ): Promise<{ url: string; expiresAt: IsoTime }>;
  setGroupImage(group: GroupId, image: ImageId): Promise<Group>;
  deleteGroupImage(group: GroupId): Promise<Group>;

  addMember(group: GroupId, member: NewMember): Promise<Group>;
  renameMember(group: GroupId, member: MemberId, name: string): Promise<Group>;
  /** Null when I left. */
  removeMember(group: GroupId, member: MemberId): Promise<Group | null>;
  claimMember(group: GroupId, member: MemberId): Promise<Group>;
  getMemberPaymentDetails(
    group: GroupId,
    member: MemberId,
    signal?: AbortSignal,
  ): Promise<PaymentDetails>;

  getInvite(group: GroupId, reset: boolean): Promise<Invite>;
  previewInvite(code: string, signal?: AbortSignal): Promise<InvitePreview>;
  openInvite(code: string, signal?: AbortSignal): Promise<InviteDetails>;
  joinInvite(code: string, input: JoinInput): Promise<JoinResult>;

  getAccess(signal?: AbortSignal): Promise<Access>;
  /** Says the same for every address, so nobody learns who has an account. */
  askForAccess(request: AccessRequest): Promise<unknown>;
  /** For the owner of this site, who got the code by email. */
  getAccessRequest(code: string, signal?: AbortSignal): Promise<AccessRequest>;
  allowAccess(code: string): Promise<AllowResult>;

  listEntries(
    group: GroupId,
    query: EntryQuery,
    signal?: AbortSignal,
  ): Promise<Page<Entry>>;
  createEntry(group: GroupId, entry: NewEntry): Promise<EntryResult>;
  importEntries(group: GroupId, entries: NewEntry[]): Promise<ImportResult>;
  getEntry(
    group: GroupId,
    entry: EntryId,
    signal?: AbortSignal,
  ): Promise<EntryDetail>;
  updateEntry(
    group: GroupId,
    entry: EntryId,
    update: EntryUpdate,
  ): Promise<EntryResult>;
  deleteEntry(
    group: GroupId,
    entry: EntryId,
    version: number,
  ): Promise<EntryResult>;
  restoreEntry(group: GroupId, entry: EntryId): Promise<EntryResult>;
  confirmEntry(group: GroupId, entry: EntryId): Promise<EntryResult>;
  setEntryImage(
    group: GroupId,
    entry: EntryId,
    image: ImageId,
  ): Promise<EntryResult>;
  deleteEntryImage(group: GroupId, entry: EntryId): Promise<EntryResult>;

  listRules(group: GroupId, signal?: AbortSignal): Promise<Rule[]>;
  createRule(group: GroupId, rule: RuleInput): Promise<RuleResult>;
  updateRule(
    group: GroupId,
    rule: RuleId,
    update: RuleUpdate,
  ): Promise<RuleResult>;
  deleteRule(group: GroupId, rule: RuleId, version: number): Promise<Group>;

  listGroupActivity(
    group: GroupId,
    query: ActivityQuery,
    signal?: AbortSignal,
  ): Promise<Page<Activity>>;
  listActivity(
    query: ActivityQuery,
    signal?: AbortSignal,
  ): Promise<Page<Activity>>;
}

/** Not part of the FairBuddy API: the public exchange rate service. */
export interface RateSource {
  /** `date` is the day the rate is from; it can be earlier than the day asked for. */
  getRate(
    from: CurrencyCode,
    to: CurrencyCode,
    date: IsoDate,
    signal?: AbortSignal,
  ): Promise<{ rate: RateString; date: IsoDate }>;
}

// ---------------------------------------------------------------- client state

/** What the store holds and the screens read. */
export interface AppState {
  profile: Profile | null;
  groups: Record<GroupId, Group>;
  deletedGroups: DeletedGroup[];
  /** Live entries only. */
  entries: Record<GroupId, Record<EntryId, Entry>>;
}

interface MutationBase {
  /** ULID from the monotonic `ulid()`, also the order of the queue. */
  id: Ulid;
  /** Mutations of one scope are sent in order; a failure blocks only its scope. */
  scope: GroupId | "me";
}
/** Changes shown at once and sent through the queue. Everything else calls ApiClient directly and waits. */
export type Mutation = MutationBase &
  (
    | { kind: "profile.put"; profile: Profile }
    | { kind: "group.create"; group: GroupInput }
    | { kind: "group.update"; groupId: GroupId; patch: GroupPatch }
    | { kind: "group.link"; groupId: GroupId; patch: GroupLinkPatch }
    | { kind: "group.image"; groupId: GroupId; blobId: Ulid | null }
    | { kind: "member.add"; groupId: GroupId; member: NewMember }
    | {
        kind: "member.rename";
        groupId: GroupId;
        memberId: MemberId;
        name: string;
      }
    | { kind: "entry.create"; groupId: GroupId; entry: NewEntry }
    | {
        kind: "entry.update";
        groupId: GroupId;
        entryId: EntryId;
        update: EntryUpdate;
      }
    | {
        kind: "entry.delete";
        groupId: GroupId;
        entryId: EntryId;
        version: number;
      }
    | { kind: "entry.restore"; groupId: GroupId; entry: Entry }
    | { kind: "entry.confirm"; groupId: GroupId; entryId: EntryId }
    | {
        kind: "entry.image";
        groupId: GroupId;
        entryId: EntryId;
        blobId: Ulid | null;
      }
  );
export type MutationKind = Mutation["kind"];

/** What sending a mutation returned; merged into the confirmed state. */
export interface Receipt {
  profile?: Profile;
  group?: Group;
  entry?: { groupId: GroupId; result: EntryResult };
}
