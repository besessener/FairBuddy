import type { Actions } from "../../hooks/data";
import type {
  ApiErrorCode,
  CurrencyCode,
  Entry,
  EntryId,
  EntryInput,
  FieldError,
  Group,
  IsoDate,
  MemberId,
  Minor,
  RateSource,
  Rule,
  RuleInput,
  RuleTemplate,
  SplitMode,
} from "../../lib/client";
import { now, todayLocal, todayUtc } from "../../lib/clock";
import { sameEntry } from "../../lib/domain/entry";
import { addDays, occurrence, occurrenceId } from "../../lib/domain/schedule";
import {
  asDefault,
  copyOf,
  type Draft,
  draftOf,
  goesOn,
  hasContent,
  isChanged,
  type KeptDraft,
  newDraft,
  nextDraft,
  type Problem,
  resolve,
  resultFor,
  type Separator,
  toggled,
  withMode,
} from "../../lib/forms/draft";
import { guessCategory } from "../../lib/forms/suggestions";
import { ulid } from "../../lib/ulid";

export interface DraftSource {
  entryId?: EntryId;
  copy?: EntryId;
  payer?: MemberId;
  preset?: Partial<Draft>;
}

/** What changes around an open editor. */
export interface World {
  group: Group;
  entries: Entry[];
  isOnline: boolean;
}

export interface EditorPorts {
  separator: Separator;
  rates: RateSource;
  prepareImage(file: File): Promise<Blob>;
  /** Lets the screen show what has just changed. */
  shown(): Promise<void>;
  actions: Pick<
    Actions,
    | "createEntry"
    | "updateEntry"
    | "deleteEntries"
    | "setEntryImage"
    | "updateGroup"
    | "run"
    | "readDraft"
    | "writeDraft"
    | "keepPhoto"
    | "readPhoto"
    | "readLast"
    | "writeLast"
  >;
}

export type RateStatus = "idle" | "loading" | "old" | "failed";
export type PhotoStatus = "idle" | "busy" | "type" | "size" | "failed";

export interface EditorState {
  draft: Draft;
  /** A draft from before that can be continued. */
  waiting: Draft | null;
  rateStatus: RateStatus;
  photoStatus: PhotoStatus;
  /** What was wrong when somebody tried to save. */
  problem: Problem | null;
  isSaving: boolean;
}

export interface SaveOptions {
  andNew?: boolean;
  allFuture?: boolean;
}
/** Rejects when it did not work; then it can be tried again. */
type Undo = () => Promise<unknown>;
export type Outcome =
  | {
      kind: "saved";
      entryId: EntryId;
      isNew: boolean;
      /** Set when it repeats. `isLater`: the first one is still to come. */
      repeat: { every: "week" | "month" | "year"; isLater: boolean } | null;
      result: { effect: Minor; share: Minor };
      undo: Undo | null;
    }
  | { kind: "problem"; problem: Problem }
  | { kind: "offline" }
  /** The first tap is still at work. */
  | { kind: "busy" }
  /** The photo it waited for is none. Saving again goes without it. */
  | { kind: "photo" }
  | { kind: "failed"; code: ApiErrorCode; fields: FieldError[] };

const CURRENCY_MS = 7 * 86_400_000;
const WRITE_AFTER_MS = 300;
/** Banks and the rate service pause at weekends and on holidays. */
const RATE_DAYS = 6;

interface LastCurrency {
  currency: CurrencyCode;
  at: number;
}
/** Known at once within one visit, so that the currency does not change under the first digit. */
const lastCurrencies = new Map<string, LastCurrency>();

const isRecent = (last: LastCurrency | null | undefined) =>
  last && now() - last.at < CURRENCY_MS ? last.currency : null;

function templateOf(input: EntryInput): RuleTemplate {
  const { title, note, category, amount, payers, split } = input;
  return { title, note, category: category ?? "other", amount, payers, split };
}

/** What an earlier try made, or a rule that somebody has changed since? */
function isSameRule(
  rule: Rule,
  wanted: Omit<RuleInput, "id">,
  input: EntryInput,
): boolean {
  const { every, start, end, template } = wanted;
  return (
    rule.every === every &&
    rule.start === start &&
    rule.end === end &&
    sameEntry({ ...input, ...rule.template }, { ...input, ...template })
  );
}

/** Null: nothing can be taken back. What can wait for a connection has no answer to wait for. */
function allOf(undos: ((() => unknown) | null)[]): Undo | null {
  const steps = undos.filter((undo) => undo !== null);
  if (steps.length === 0) return null;
  return () => Promise.all(steps.map((undo) => undo()));
}

/** The expenses a rule has created since it was made to begin with `from`. */
function madeBy({ id, every, start, end, next }: Rule, from: IsoDate) {
  const made: EntryId[] = [];
  const stop = next ?? addDays(end!, 1);
  for (let k = 0; ; k += 1) {
    const day = occurrence(start, every, k);
    if (day >= stop) return made;
    if (day >= from) made.push(occurrenceId(id, k, day));
  }
}

/** One open editor: its draft, what it waits for, and saving. */
export class Editor {
  private state: EditorState;
  private readonly listeners = new Set<() => void>();
  /** Currency and day the present rate is for. */
  private rateKey: string;
  private rateLoad: Promise<void> | null = null;
  /** Whether it has worked. */
  private photoLoad: Promise<boolean> | null = null;
  private isStarted = false;
  private isTouched = false;
  private writeTimer: ReturnType<typeof setTimeout> | undefined;
  private isDone = false;

  constructor(
    private readonly ports: EditorPorts,
    private world: World,
    private readonly source: DraftSource,
  ) {
    const draft = this.first();
    this.state = {
      draft,
      waiting: null,
      rateStatus: "idle",
      photoStatus: "idle",
      problem: null,
      isSaving: false,
    };
    this.rateKey = draft.rate.by === "service" ? this.keyOf(draft) : "";
    this.isTouched = source.preset !== undefined;
  }

  private first(): Draft {
    const { source } = this;
    const { separator } = this.ports;
    const { group, entries } = this.world;
    const today = todayLocal();
    const find = (id?: EntryId) => entries.find((entry) => entry.id === id);
    const stored = find(source.entryId);
    const model = find(source.copy);
    if (stored)
      return { ...draftOf(stored, group, separator), ...source.preset };
    const start = model
      ? copyOf(model, group, today, separator)
      : newDraft(
          group,
          today,
          isRecent(lastCurrencies.get(group.id)),
          separator,
        );
    const payer = group.members.find(
      ({ id, archived }) => id === source.payer && !archived,
    );
    return {
      ...start,
      ...(payer && { payers: { by: "one", member: payer.id } as const }),
      ...source.preset,
    };
  }

  setWorld(world: World): void {
    this.world = world;
  }

  private get key(): string {
    return this.source.entryId ?? this.world.group.id;
  }

  // ---------------------------------------------------------------- life

  /** Looks for a draft from before and for the currency used last. */
  async start(): Promise<void> {
    const { actions } = this.ports;
    this.loadRate();
    if (this.isStarted) return;
    this.isStarted = true;
    const isPlain = !this.source.copy && !this.source.preset;
    const [found, last] = await Promise.all([
      isPlain ? actions.readDraft<KeptDraft>(this.key) : null,
      actions.readLast<LastCurrency>(`currency.${this.world.group.id}`),
    ]);
    const kept = found && this.isSaved(found.draft) ? null : found;
    if (this.isTouched || this.isDone) {
      const isOther = kept && kept.draft.id !== this.state.draft.id;
      if (isOther && hasContent(kept.draft))
        this.update({ waiting: kept.draft });
      return;
    }
    // Drafts of earlier versions have none.
    if (kept) kept.draft.ruleId ??= ulid();
    if (kept && goesOn(kept, now())) {
      this.isTouched = true;
      this.replace(kept.draft);
      return;
    }
    if (kept) this.update({ waiting: kept.draft });
    const currency = isRecent(last);
    const { draft } = this.state;
    if (isPlain && !draft.stored && currency && currency !== draft.currency)
      this.replace({ ...draft, currency });
  }

  /** The page was gone right after saving, before it could remove the draft. */
  private isSaved(draft: Draft): boolean {
    const held = this.world.entries.find(({ id }) => id === draft.id);
    if (!held || !draft.stored) return held !== undefined;
    const { input } = resolve(draft, this.world.group);
    return (
      input !== null &&
      !sameEntry(input, draft.stored) &&
      sameEntry(input, held)
    );
  }

  /** `isLeaving` is false when the page goes away or changes its layout while the editor is open. */
  stop(isLeaving: boolean): void {
    clearTimeout(this.writeTimer);
    this.write(isLeaving);
  }

  private write(closed: boolean): void {
    const { draft, waiting } = this.state;
    if (!this.isTouched || this.isDone) return;
    const keep = isChanged(draft, resolve(draft, this.world.group));
    // An older draft stays until somebody has decided about it, or leaves another one behind.
    if (waiting && !(closed && keep)) return;
    const kept: KeptDraft = { draft, closed, at: now() };
    void this.ports.actions.writeDraft(this.key, keep ? kept : null);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = (): EditorState => this.state;

  private update(change: Partial<EditorState>): void {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  /** Another draft altogether. */
  private replace(draft: Draft): void {
    this.rateKey = draft.rate.by === "service" ? this.keyOf(draft) : "";
    this.update({ draft, problem: null, photoStatus: "idle" });
    this.loadRate();
  }

  // ------------------------------------------------------------- changes

  set = (change: Partial<Draft>): void => {
    const { draft } = this.state;
    const next = { ...draft, ...change };
    if (change.category) next.categoryChosen = change.categoryChosen ?? true;
    if (change.split) next.splitChosen = change.splitChosen ?? true;
    if (change.title !== undefined && !next.categoryChosen)
      next.category = guessCategory(change.title, this.world.entries);
    if (change.currency && change.currency !== draft.currency && !change.rate)
      next.rate = { by: "none" };
    // Money that comes back does so once.
    if (next.kind === "refund") next.repeat = null;
    if (next.currency !== this.world.group.currency) next.repeat = null;
    this.isTouched = true;
    this.update({ draft: next, problem: null });
    this.loadRate();
    clearTimeout(this.writeTimer);
    this.writeTimer = setTimeout(() => this.write(false), WRITE_AFTER_MS);
  };

  setMode = (mode: SplitMode): void => {
    const { draft } = this.state;
    const { separator } = this.ports;
    this.set({
      split: withMode(draft, mode, this.world.group, separator).split,
    });
  };

  toggle = (member: MemberId): void => {
    this.set({
      split: toggled(this.state.draft, member, this.world.group).split,
    });
  };

  /** Shows what is wrong with a field before somebody saves. */
  reject = (field: Problem["field"]): void => {
    const { problems } = resolve(this.state.draft, this.world.group);
    const problem = problems.find((each) => each.field === field);
    if (problem) this.update({ problem });
  };

  resume = (): void => {
    const { waiting } = this.state;
    if (!waiting) return;
    this.isTouched = true;
    this.update({ waiting: null });
    this.replace(waiting);
  };

  startNew = (): void => {
    this.update({ waiting: null });
    void this.ports.actions.writeDraft(this.key, null);
  };

  discard = (): void => {
    this.isDone = true;
    clearTimeout(this.writeTimer);
    void this.ports.actions.writeDraft(this.key, null);
  };

  // -------------------------------------------------------- rate and photo

  private keyOf({ currency, date }: Draft): string {
    return `${currency} ${date}`;
  }

  /** Again when the currency or the day has changed. */
  loadRate(): void {
    const { draft } = this.state;
    const main = this.world.group.currency;
    const key = this.keyOf(draft);
    if (draft.currency === main || draft.rate.by === "hand") {
      this.rateKey = "";
      this.rateLoad = null;
      if (this.state.rateStatus !== "idle") this.update({ rateStatus: "idle" });
      return;
    }
    if (key === this.rateKey) return;
    this.rateKey = key;
    this.update({ rateStatus: "loading" });
    const isCurrent = () =>
      this.rateKey === key && this.state.draft.rate.by !== "hand";
    this.rateLoad = this.ports.rates
      .getRate(draft.currency, main, draft.date)
      .then(({ rate, date }) => {
        if (!isCurrent()) return;
        const today = todayUtc();
        const day = draft.date < today ? draft.date : today;
        this.update({
          draft: { ...this.state.draft, rate: { by: "service", rate, date } },
          rateStatus: date < addDays(day, -RATE_DAYS) ? "old" : "idle",
        });
      })
      .catch(() => {
        if (!isCurrent()) return;
        this.update({
          draft: { ...this.state.draft, rate: { by: "none" } },
          rateStatus: "failed",
        });
      });
  }

  pickPhoto = async (file: File): Promise<void> => {
    this.photoLoad = this.loadPhoto(file);
    await this.photoLoad;
  };

  private async loadPhoto(file: File): Promise<boolean> {
    this.update({ photoStatus: "busy" });
    try {
      const jpeg = await this.ports.prepareImage(file);
      const blobId = await this.ports.actions.keepPhoto(jpeg);
      this.set({ photo: { kind: "local", blobId } });
      this.update({ photoStatus: "idle" });
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      this.update({
        photoStatus: reason === "type" || reason === "size" ? reason : "failed",
      });
      return false;
    }
  }

  // --------------------------------------------------------------- saving

  async save(options: SaveOptions = {}): Promise<Outcome> {
    if (this.state.isSaving) return { kind: "busy" };
    const photo = this.state.photoStatus === "busy" ? this.photoLoad : null;
    this.update({ isSaving: true });
    try {
      // The button answers first: with many entries the rest takes a moment.
      await this.ports.shown();
      if (this.state.rateStatus === "loading") await this.rateLoad;
      if (photo && !(await photo)) return { kind: "photo" };
      return await this.check(options);
    } catch (error) {
      const { code = "internal", fields = [] } = error as {
        code?: ApiErrorCode;
        fields?: FieldError[];
      };
      // Only the server knows how long ago a rule may begin.
      if (fields.some(({ path }) => path === "from"))
        return this.refuse({ field: "date", code: "rules" });
      return { kind: "failed", code, fields };
    } finally {
      this.update({ isSaving: false });
    }
  }

  private refuse(problem: Problem): Outcome {
    this.update({ problem });
    return { kind: "problem", problem };
  }

  private async check({
    andNew = false,
    allFuture = false,
  }: SaveOptions): Promise<Outcome> {
    const { draft } = this.state;
    const group = this.world.group;
    const { input, problems } = resolve(draft, group);
    const [problem] = problems;
    if (problem || !input)
      return this.refuse(problem ?? { field: "amount", code: "required" });
    const isAllowedOffline = !draft.stored && !draft.repeat;
    if (!isAllowedOffline && !this.world.isOnline) return { kind: "offline" };

    const saved = draft.stored
      ? await this.saveChanges(draft, draft.stored, input, allFuture)
      : await this.saveNew(draft, input);
    const undo = allOf([saved.undo, this.saveDefault(draft, group)]);
    this.afterwards(draft, andNew);
    return {
      kind: "saved",
      isNew: !draft.stored,
      repeat: null,
      ...saved,
      result: resultFor(group.me, saved.entryId, input),
      undo,
    };
  }

  private afterwards(draft: Draft, andNew: boolean): void {
    const { actions, separator } = this.ports;
    const group = this.world.group;
    clearTimeout(this.writeTimer);
    if (!this.state.waiting) void actions.writeDraft(this.key, null);
    if (!draft.stored) {
      const last = { currency: draft.currency, at: now() };
      lastCurrencies.set(group.id, last);
      void actions.writeLast(`currency.${group.id}`, last);
    }
    if (andNew) {
      this.isTouched = false;
      this.replace(nextDraft(draft, group, separator));
    } else this.isDone = true;
  }

  private saveDefault(draft: Draft, group: Group): (() => void) | null {
    if (!draft.remember || !this.world.isOnline) return null;
    const split = asDefault(draft, resolve(draft, group), group);
    return split
      ? this.ports.actions.updateGroup(group.id, { defaultSplit: split }).undo
      : null;
  }

  private async photoOf({ photo }: Draft): Promise<Blob | null> {
    return photo?.kind === "local"
      ? this.ports.actions.readPhoto(photo.blobId)
      : null;
  }

  private async saveNew(draft: Draft, input: EntryInput) {
    const { actions } = this.ports;
    const group = this.world.group;
    const jpeg = await this.photoOf(draft);
    if (draft.repeat) return this.saveRule(draft, input, jpeg);
    const { undo } = actions.createEntry(
      group.id,
      { ...input, id: draft.id },
      jpeg ?? undefined,
    );
    return { entryId: draft.id, undo };
  }

  /** Saving again finds the rule of a try whose answer was lost. One with something else in it is replaced. */
  private async makeRule(
    wanted: Omit<RuleInput, "id">,
    input: EntryInput,
  ): Promise<Rule> {
    const { actions } = this.ports;
    const { id: groupId } = this.world.group;
    const create = async () => {
      const { ruleId: id } = this.state.draft;
      const { rule } = await actions.run(
        (client) => client.createRule(groupId, { ...wanted, id }),
        groupId,
      );
      return rule;
    };
    const rule = await create();
    if (isSameRule(rule, wanted, input)) return rule;
    await actions.run(
      (client) => client.deleteRule(groupId, rule.id, rule.version),
      groupId,
    );
    const made = madeBy(rule, wanted.from ?? rule.start);
    if (made.length > 0) actions.deleteEntries(groupId, made);
    this.update({ draft: { ...this.state.draft, ruleId: ulid() } });
    return create();
  }

  /** The rule makes the first expense itself, if it is due by tomorrow. */
  private async saveRule(
    { date, repeat }: Draft,
    input: EntryInput,
    jpeg: Blob | null,
    from?: IsoDate,
  ) {
    const { actions } = this.ports;
    const { id: groupId } = this.world.group;
    const { every, end } = repeat!;
    const rule = await this.makeRule(
      {
        every,
        end,
        start: date,
        ...(from && { from }),
        template: templateOf(input),
      },
      input,
    );
    const isLater = date > addDays(todayUtc(), 1);
    const { id, version } = rule;
    const entryId = occurrenceId(id, 0, date);
    if (!from && !isLater && jpeg)
      actions.setEntryImage(groupId, entryId, jpeg);
    return {
      entryId,
      repeat: { every, isLater },
      undo: async () => {
        await actions.run(
          (client) => client.deleteRule(groupId, id, version),
          groupId,
        );
        const made = madeBy(rule, from ?? date);
        if (made.length > 0) actions.deleteEntries(groupId, made);
      },
    };
  }

  private async saveChanges(
    draft: Draft,
    stored: Entry,
    input: EntryInput,
    allFuture: boolean,
  ) {
    const { actions } = this.ports;
    const { id: groupId } = this.world.group;
    const undos: ((() => unknown) | null)[] = [];
    const jpeg = await this.photoOf(draft);
    if (allFuture && stored.ruleId)
      undos.push(await this.changeRule(stored.ruleId, input));
    let repeat = null;
    if (draft.repeat) {
      const next = addDays(draft.date, 1);
      const today = todayLocal();
      const made = await this.saveRule(
        draft,
        input,
        null,
        next > today ? next : today,
      );
      repeat = { ...made.repeat, isLater: false };
      undos.push(made.undo);
    }
    if (!sameEntry(input, stored)) {
      const { version } = stored;
      const change = { ...input, version };
      undos.push(actions.updateEntry(groupId, stored.id, change).undo);
    }
    if (jpeg || (!draft.photo && stored.imageId))
      undos.push(actions.setEntryImage(groupId, stored.id, jpeg).undo);
    return { entryId: stored.id, repeat, undo: allOf(undos) };
  }

  /** The rule first, so that a failure leaves everything as it was. Null: there is no such rule any more. */
  private async changeRule(
    ruleId: string,
    input: EntryInput,
  ): Promise<Undo | null> {
    const { actions } = this.ports;
    const { id: groupId } = this.world.group;
    const change = (template: Partial<RuleTemplate>) =>
      actions.run(async (client) => {
        const rules = await client.listRules(groupId);
        const rule = rules.find(({ id }) => id === ruleId);
        if (!rule || rule.status === "ended") return null;
        const { version, every, start, end, status } = rule;
        await client.updateRule(groupId, ruleId, {
          version,
          every,
          start,
          end,
          status,
          template: { ...rule.template, ...template },
        });
        return rule.template;
      }, groupId);
    // The note belongs to this one entry.
    const { title, category, amount, payers, split } = templateOf(input);
    const before = await change({ title, category, amount, payers, split });
    return before && (() => change(before));
  }
}
