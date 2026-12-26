import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Entry, IsoDate, Rule, RuleInput } from "../../lib/client";
import { setClock } from "../../lib/clock";
import { nextDue } from "../../lib/data/recurring";
import { occurrenceId } from "../../lib/domain/schedule";
import { draftOf, type KeptDraft } from "../../lib/forms/draft";
import {
  ADA,
  BEN,
  draft,
  entry,
  group,
  left,
  MIA,
  TODAY,
} from "../../lib/forms/fixtures.mjs";
import {
  type DraftSource,
  Editor,
  type EditorPorts,
  type World,
} from "./editor";
import { sourceOf } from "./source";

const NOON = Date.parse(`${TODAY}T12:00:00Z`);
interface Rate {
  rate: string;
  date: IsoDate;
}
const CZK: Rate = { rate: "0.04", date: "2026-06-12" };

beforeEach(() => {
  vi.useFakeTimers();
  setClock(() => NOON);
});
afterEach(() => {
  vi.useRealTimers();
  setClock(null);
});

/** Takes any arguments, to look at them later. */
const spy = <R>(answer: () => R) => vi.fn<(...args: unknown[]) => R>(answer);

/** Every test has a group of its own, because the last currency is remembered for each. */
let count = 0;

function setUp(
  source: DraftSource = {},
  world: Partial<World> = {},
  kept: KeptDraft | null = null,
  last: unknown = null,
) {
  count += 1;
  const of = { ...group(), id: `g${count}`, ...world.group };
  const undo = {
    ...{ create: vi.fn(), update: vi.fn(), image: vi.fn(), group: vi.fn() },
  };
  const rule: Partial<Rule> = {
    ...{ id: "r", version: 3, every: "month", start: TODAY, end: null },
    ...{ status: "active", template: { note: "Old note" } as never },
  };
  const client = {
    // Like the server, which makes at once what is due by tomorrow.
    createRule: vi.fn((_group: string, input: RuleInput) => {
      const { from = input.start } = input;
      const later = from > "2026-06-17" ? from : "2026-06-17";
      const next = nextDue(input, later)?.day ?? null;
      return Promise.resolve({ rule: { ...input, version: 1, next } });
    }),
    deleteRule: vi.fn(() => Promise.resolve()),
    listRules: vi.fn(() => Promise.resolve([rule])),
    updateRule: vi.fn(() => Promise.resolve()),
  };
  const getRate = vi.fn((): Promise<Rate> => Promise.resolve(CZK));
  const prepareImage = vi.fn((file: File) => Promise.resolve(file as Blob));
  const actions = {
    createEntry: spy(() => ({ undo: undo.create })),
    updateEntry: spy(() => ({ undo: undo.update })),
    deleteEntries: vi.fn(),
    setEntryImage: spy(() => ({ undo: undo.image })),
    updateGroup: spy(() => ({ undo: undo.group })),
    run: vi.fn((task: (api: typeof client) => unknown) =>
      Promise.resolve(task(client)),
    ),
    readDraft: vi.fn(() => Promise.resolve(kept)),
    writeDraft: spy(() => Promise.resolve()),
    keepPhoto: vi.fn(() => Promise.resolve("blob")),
    readPhoto: vi.fn(() => Promise.resolve(new Blob(["x"]))),
    readLast: vi.fn(() => Promise.resolve(last)),
    writeLast: spy(() => Promise.resolve()),
  };
  const shown = vi.fn(() => Promise.resolve());
  const ports = {
    ...{ separator: ".", rates: { getRate }, prepareImage, actions },
    shown,
  } as unknown as EditorPorts;
  const full: World = { entries: [], isOnline: true, ...world, group: of };
  const editor = new Editor(ports, full, source);
  const state = () => editor.getState();
  const settle = () => vi.advanceTimersByTimeAsync(0);
  return {
    ...{ editor, state, actions, client, getRate, prepareImage, undo },
    ...{ settle, shown, world: full, id: of.id, rule },
  };
}

const kept = (closed: boolean, at = NOON): KeptDraft => ({
  draft: draft({ amount: "7", title: "Boat" }),
  closed,
  at,
});

describe("what an address wants to change", () => {
  const held = [entry(), entry({ id: "p1", kind: "payment" })];
  it.each([
    ["nothing", {}, "ready", "ready"],
    ["an entry that is only looked at", { e: "gone" }, "ready", "ready"],
    ["an expense", { e: "e1", edit: true }, "ready", "ready"],
    ["a payment", { e: "p1", edit: true }, "loading", "gone"],
    ["what is not there", { e: "gone", edit: true }, "loading", "gone"],
    ["the model of a copy", { copy: "e1" }, "ready", "ready"],
    ["a model that is not there", { copy: "gone" }, "loading", "ready"],
  ] as const)("%s", (_, url, before, after) => {
    expect(sourceOf(url, held, false)).toBe(before);
    expect(sourceOf(url, held, true)).toBe(after);
  });
});

describe("opening", () => {
  it("starts a new expense, with the payer of the address", () => {
    expect(setUp().state()).toMatchObject({
      draft: { date: TODAY, payers: { member: ADA }, amount: "" },
      ...{ waiting: null, problem: null, isSaving: false },
      ...{ rateStatus: "idle", photoStatus: "idle" },
    });
    expect(setUp({ payer: BEN }).state().draft.payers).toEqual({
      by: "one",
      member: BEN,
    });
    const gone = setUp({ payer: BEN }, { group: left() });
    expect(gone.state().draft.payers).toMatchObject({ member: ADA });
  });

  it("edits, copies and takes what was handed over", () => {
    const entries = [entry()];
    const edit = setUp({ entryId: "e1", preset: { note: "x" } }, { entries });
    expect(edit.state().draft).toMatchObject({ id: "e1", note: "x" });
    const copy = setUp({ copy: "e1" }, { entries });
    expect(copy.state().draft).toMatchObject({ stored: null, title: "Dinner" });
    expect(setUp({ preset: { title: "Taxi" } }).state().draft.title).toBe(
      "Taxi",
    );
  });

  it("does not offer what was saved right before a reload", async () => {
    const boat = kept(false);
    const { id } = boat.draft;
    const saved = setUp({}, { entries: [entry({ id })] }, boat);
    await saved.editor.start();
    expect(saved.state()).toMatchObject({
      draft: { amount: "" },
      waiting: null,
    });

    const old = entry();
    const change = (title: string, stored: Entry): KeptDraft => ({
      ...boat,
      draft: { ...draftOf(stored, group(), "."), title },
    });
    const start = async (now: Entry, title: string) => {
      const { editor, state } = setUp(
        { entryId: "e1" },
        { entries: [now] },
        change(title, old),
      );
      await editor.start();
      return state().draft;
    };
    const next = { ...old, title: "Lunch", version: 2 };
    expect((await start(next, "Lunch")).stored).toEqual(next);
    expect(await start(next, "Brunch")).toMatchObject({ title: "Brunch" });
    expect(await start(old, "Lunch")).toMatchObject({ title: "Lunch" });
    // Only the picture is different, and it is not saved.
    expect((await start({ ...old, version: 2 }, "Dinner")).stored).toEqual(old);
  });

  it("goes on after a reload", async () => {
    const { editor, state, actions, id } = setUp({}, {}, kept(false));
    await editor.start();
    expect(actions.readDraft).toHaveBeenCalledWith(id);
    expect(state()).toMatchObject({ draft: { amount: "7" }, waiting: null });
    // Started twice, it does not offer its own draft.
    await editor.start();
    expect(state().waiting).toBeNull();
  });

  it("offers a draft that was closed", async () => {
    const { editor, state, actions, id } = setUp({}, {}, kept(true));
    const seen = vi.fn();
    const stop = editor.subscribe(seen);
    await editor.start();
    expect(seen).toHaveBeenCalled();
    expect(state()).toMatchObject({
      draft: { amount: "" },
      waiting: { amount: "7" },
    });
    editor.resume();
    expect(state()).toMatchObject({ draft: { amount: "7" }, waiting: null });
    seen.mockClear();
    stop();
    editor.resume();
    editor.startNew();
    expect(seen).not.toHaveBeenCalled();
    expect(actions.writeDraft).toHaveBeenLastCalledWith(id, null);
  });

  it("does not replace what somebody has typed meanwhile", async () => {
    const { editor, state } = setUp({}, {}, kept(false));
    const started = editor.start();
    editor.set({ amount: "3" });
    await started;
    expect(state()).toMatchObject({
      draft: { amount: "3" },
      waiting: { amount: "7" },
    });
    const same = setUp({}, {}, kept(false));
    const own = same.editor.start();
    same.editor.set({ ...kept(false).draft, amount: "3" });
    await own;
    expect(same.state().waiting).toBeNull();
    const none = setUp({}, {}, { ...kept(false), draft: draft() });
    const again = none.editor.start();
    none.editor.set({ amount: "3" });
    await again;
    expect(none.state().waiting).toBeNull();
  });

  it("looks for no draft when it already has something", async () => {
    const { editor, actions } = setUp(
      { preset: { title: "a" } },
      {},
      kept(true),
    );
    await editor.start();
    expect(actions.readDraft).not.toHaveBeenCalled();
    const copy = setUp({ copy: "e1" }, { entries: [entry()] }, null, {
      currency: "CZK",
      at: NOON,
    });
    await copy.editor.start();
    expect(copy.actions.readDraft).not.toHaveBeenCalled();
    expect(copy.state().draft.currency).toBe("EUR");
  });

  it("takes the currency of the last week", async () => {
    const week = 7 * 86_400_000;
    const last = (at: number) => ({ currency: "CZK", at });
    const recent = setUp({}, {}, null, last(NOON - week + 1));
    await recent.editor.start();
    expect(recent.state().draft.currency).toBe("CZK");
    const old = setUp({}, {}, null, last(NOON - week));
    await old.editor.start();
    expect(old.state().draft.currency).toBe("EUR");
    const edit = setUp(
      { entryId: "e1" },
      { entries: [entry()] },
      null,
      last(NOON),
    );
    await edit.editor.start();
    expect(edit.state().draft.currency).toBe("EUR");
  });
});

describe("typing", () => {
  it("guesses the category until somebody picks one", () => {
    const { editor, state } = setUp();
    editor.set({ title: "Taxi" });
    expect(state().draft).toMatchObject({
      category: "transport",
      categoryChosen: false,
    });
    editor.set({ category: "gifts" });
    editor.set({ title: "Pizza" });
    expect(state().draft).toMatchObject({
      category: "gifts",
      categoryChosen: true,
    });
  });

  it("knows a split that somebody has changed", () => {
    const { editor, state } = setUp();
    expect(state().draft.splitChosen).toBe(false);
    editor.toggle(BEN);
    expect(state().draft.split.members).toEqual([ADA, MIA]);
    expect(state().draft.splitChosen).toBe(true);
    editor.setMode("shares");
    expect(state().draft.split).toMatchObject({
      mode: "shares",
      shares: { [ADA]: 1, [BEN]: 0 },
    });
  });

  it("repeats only expenses in the currency of the group", () => {
    const { editor, state } = setUp();
    const repeat = { every: "month", end: null } as const;
    editor.set({ repeat });
    expect(state().draft.repeat).toEqual(repeat);
    editor.set({ kind: "refund" });
    expect(state().draft.repeat).toBeNull();
    editor.set({ kind: "expense", repeat });
    editor.set({ currency: "CZK" });
    expect(state().draft.repeat).toBeNull();
  });

  it("keeps the draft on the device a moment later", async () => {
    const { editor, actions, id } = setUp();
    editor.set({ amount: "1" });
    editor.set({ amount: "12" });
    await vi.advanceTimersByTimeAsync(299);
    expect(actions.writeDraft).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(actions.writeDraft).toHaveBeenCalledTimes(1);
    expect(actions.writeDraft).toHaveBeenCalledWith(id, {
      draft: expect.objectContaining({ amount: "12" }),
      closed: false,
      at: NOON,
    });
    editor.set({ amount: "" });
    editor.stop(true);
    expect(actions.writeDraft).toHaveBeenLastCalledWith(id, null);
    await vi.advanceTimersByTimeAsync(1000);
    expect(actions.writeDraft).toHaveBeenCalledTimes(2);
  });

  it("writes nothing when nothing was touched or it was thrown away", () => {
    const { editor, actions, id } = setUp();
    editor.stop(true);
    expect(actions.writeDraft).not.toHaveBeenCalled();
    editor.set({ amount: "1" });
    editor.discard();
    editor.stop(true);
    expect(actions.writeDraft.mock.calls).toEqual([[id, null]]);
  });

  it("keeps an older draft until another one is left behind", async () => {
    const { editor, actions, id } = setUp({}, {}, kept(true));
    await editor.start();
    editor.set({ amount: "1" });
    editor.stop(false);
    expect(actions.writeDraft).not.toHaveBeenCalled();
    editor.stop(true);
    expect(actions.writeDraft).toHaveBeenCalledWith(id, {
      draft: expect.objectContaining({ amount: "1" }),
      closed: true,
      at: NOON,
    });
  });
});

describe("the rate", () => {
  it("is loaded for a currency and a day", async () => {
    const { editor, state, getRate, settle } = setUp();
    editor.set({ amount: "100", currency: "CZK" });
    expect(state().rateStatus).toBe("loading");
    expect(getRate).toHaveBeenCalledWith("CZK", "EUR", TODAY);
    await settle();
    expect(state()).toMatchObject({
      draft: { rate: { by: "service", ...CZK } },
      rateStatus: "idle",
    });
    editor.set({ title: "a" });
    expect(getRate).toHaveBeenCalledTimes(1);
    editor.set({ date: "2026-06-01" });
    expect(getRate).toHaveBeenCalledTimes(2);
    await settle();
    editor.set({ currency: "EUR" });
    expect(state()).toMatchObject({ draft: { rate: { by: "none" } } });
    expect(getRate).toHaveBeenCalledTimes(2);
  });

  it("of a stored expense stays as it was", async () => {
    const foreign = entry({ currency: "CZK", rate: "0.05", baseAmount: 150 });
    const { editor, state, getRate, settle } = setUp(
      { entryId: "e1" },
      { entries: [foreign] },
    );
    await editor.start();
    editor.set({ title: "Lunch" });
    await settle();
    expect(getRate).not.toHaveBeenCalled();
    expect(state().draft.rate).toMatchObject({ rate: "0.05" });
  });

  it("is loaded for a copy, which is of today", async () => {
    const foreign = entry({ currency: "CZK", rate: "0.05", baseAmount: 150 });
    const { editor, state, settle } = setUp(
      { copy: "e1" },
      { entries: [foreign] },
    );
    await editor.start();
    await settle();
    expect(state().draft.rate).toEqual({ by: "service", ...CZK });
  });

  it("is called old after six days", async () => {
    const statusFor = async (date: string, day = TODAY) => {
      const { editor, state, getRate, settle } = setUp();
      getRate.mockResolvedValue({ rate: "2", date });
      editor.set({ currency: "CZK", date: day });
      await settle();
      return state().rateStatus;
    };
    expect(await statusFor("2026-06-09")).toBe("idle");
    expect(await statusFor("2026-06-08")).toBe("old");
    expect(await statusFor("2026-06-15", "2026-07-30")).toBe("idle");
    expect(await statusFor("2026-01-05", "2026-01-08")).toBe("idle");
  });

  it("can fail and is asked for once, until the day or the currency changes", async () => {
    const { editor, state, getRate, settle } = setUp();
    getRate.mockRejectedValueOnce(new Error("down"));
    editor.set({ currency: "CZK" });
    await settle();
    expect(state()).toMatchObject({
      draft: { rate: { by: "none" } },
      rateStatus: "failed",
    });
    editor.loadRate();
    expect(getRate).toHaveBeenCalledTimes(1);
    editor.set({ date: "2026-06-14" });
    await settle();
    expect(state().draft.rate.by).toBe("service");
  });

  it("never replaces what somebody typed, or a later choice", async () => {
    const { editor, state, getRate, settle } = setUp();
    let answer: (rate: Rate) => void = () => undefined;
    getRate.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    editor.set({ currency: "CZK" });
    editor.set({ rate: { by: "hand", base: "3" } });
    expect(state().rateStatus).toBe("idle");
    answer(CZK);
    await settle();
    expect(state().draft.rate).toEqual({ by: "hand", base: "3" });
    let fail: (error: Error) => void = () => undefined;
    getRate.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    editor.set({ currency: "USD" });
    editor.set({ currency: "PLN" });
    await settle();
    fail(new Error("down"));
    await settle();
    expect(state()).toMatchObject({
      draft: { rate: { by: "service" } },
      rateStatus: "idle",
    });
  });
});

describe("a photo", () => {
  const file = new File(["x"], "a.jpg");
  it("is kept on the device", async () => {
    const { editor, state } = setUp();
    const picked = editor.pickPhoto(file);
    expect(state().photoStatus).toBe("busy");
    await picked;
    expect(state()).toMatchObject({
      draft: { photo: { kind: "local", blobId: "blob" } },
      photoStatus: "idle",
    });
  });

  it.each(["type", "size", "failed"])("can be refused: %s", async (reason) => {
    const { editor, state, prepareImage } = setUp();
    prepareImage.mockRejectedValue(
      reason === "failed" ? "?" : new Error(reason),
    );
    await editor.pickPhoto(file);
    expect(state()).toMatchObject({
      photoStatus: reason,
      draft: { photo: null },
    });
    prepareImage.mockRejectedValue(new Error("other"));
    await editor.pickPhoto(file);
    expect(state().photoStatus).toBe("failed");
  });
});

describe("saving a new expense", () => {
  it("lets the button answer before the work starts", async () => {
    const { editor, state, actions, shown } = setUp();
    editor.set({ amount: "30", title: "Taxi" });
    const seen = Promise.withResolvers<void>();
    shown.mockReturnValue(seen.promise);
    const saving = editor.save();
    expect(state().isSaving).toBe(true);
    await Promise.resolve();
    expect(actions.createEntry).not.toHaveBeenCalled();
    seen.resolve();
    expect((await saving).kind).toBe("saved");
    expect(actions.createEntry).toHaveBeenCalledOnce();
  });

  it("creates it and says what it means for me", async () => {
    const { editor, state, actions, undo, id } = setUp();
    editor.set({ amount: "30", title: "Taxi" });
    const { id: draftId } = state().draft;
    const saving = editor.save();
    expect(state().isSaving).toBe(true);
    expect(await editor.save()).toEqual({ kind: "busy" });
    const outcome = await saving;
    expect(outcome).toEqual({
      ...{ kind: "saved", entryId: draftId, isNew: true, repeat: null },
      ...{ result: { effect: 2000, share: 1000 }, undo: expect.any(Function) },
    });
    expect(state().isSaving).toBe(false);
    expect(actions.createEntry).toHaveBeenCalledWith(
      id,
      expect.objectContaining({ id: draftId, amount: 3000, title: "Taxi" }),
      undefined,
    );
    expect(actions.writeDraft).toHaveBeenLastCalledWith(id, null);
    expect(actions.writeLast).toHaveBeenCalledWith(`currency.${id}`, {
      currency: "EUR",
      at: NOON,
    });
    if (outcome.kind === "saved") await outcome.undo!();
    expect(undo.create).toHaveBeenCalledTimes(1);
    editor.stop(true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(actions.writeDraft).toHaveBeenCalledTimes(1);
  });

  it("points at what is missing", async () => {
    const { editor, state, actions } = setUp();
    const problem = { field: "amount", code: "required" };
    expect(await editor.save()).toEqual({ kind: "problem", problem });
    expect(state().problem).toEqual(problem);
    expect(actions.createEntry).not.toHaveBeenCalled();
    editor.set({ amount: "1" });
    expect(state().problem).toBeNull();
  });

  it("shows what is wrong with one field before saving", () => {
    const { editor, state } = setUp();
    editor.set({ amount: "10" });
    editor.setMode("exact");
    const { split } = state().draft;
    const amounts = { [ADA]: "1", [BEN]: "1", [MIA]: "1" };
    editor.set({ split: { ...split, amounts } });
    editor.reject("payers");
    expect(state().problem).toBeNull();
    editor.reject("split");
    expect(state().problem).toEqual({ field: "split", code: "exact_sum" });
  });

  it("waits for the rate, takes the photo along and remembers the currency", async () => {
    const { editor, actions, world } = setUp();
    editor.set({ amount: "100", currency: "CZK" });
    editor.set({ photo: { kind: "local", blobId: "blob" } });
    expect((await editor.save()).kind).toBe("saved");
    expect(actions.readPhoto).toHaveBeenCalledWith("blob");
    expect(actions.createEntry).toHaveBeenCalledWith(
      world.group.id,
      expect.objectContaining({ baseAmount: 400, rate: "0.04" }),
      expect.any(Blob),
    );
    const next = new Editor(
      { separator: ".", actions, rates: { getRate: vi.fn() } } as never,
      world,
      {},
    );
    expect(next.getState().draft.currency).toBe("CZK");
  });

  it("waits for a photo that is still being made smaller", async () => {
    const { editor, actions, prepareImage } = setUp();
    const small = Promise.withResolvers<Blob>();
    prepareImage.mockReturnValue(small.promise);
    editor.set({ amount: "1" });
    void editor.pickPhoto(new File(["x"], "a.jpg"));
    const saving = editor.save();
    await vi.advanceTimersByTimeAsync(1000);
    expect(actions.createEntry).not.toHaveBeenCalled();
    small.resolve(new Blob(["x"]));
    expect((await saving).kind).toBe("saved");
    expect(actions.readPhoto).toHaveBeenCalledWith("blob");
    expect(actions.createEntry).toHaveBeenCalledWith(
      ...[expect.anything(), expect.anything(), expect.any(Blob)],
    );
  });

  it("says that the photo is none before it saves without it", async () => {
    const { editor, state, actions, prepareImage } = setUp();
    prepareImage.mockRejectedValue(new Error("type"));
    editor.set({ amount: "1" });
    void editor.pickPhoto(new File(["x"], "a.txt"));
    expect(await editor.save()).toEqual({ kind: "photo" });
    expect(state()).toMatchObject({ photoStatus: "type", isSaving: false });
    expect(actions.createEntry).not.toHaveBeenCalled();
    expect((await editor.save()).kind).toBe("saved");
  });

  it("works offline, but not when it repeats", async () => {
    const { editor, actions } = setUp({}, { isOnline: false });
    editor.set({ amount: "1", repeat: { every: "week", end: null } });
    expect(await editor.save()).toEqual({ kind: "offline" });
    editor.set({ repeat: null, remember: true });
    editor.toggle(BEN);
    editor.setMode("shares");
    expect((await editor.save()).kind).toBe("saved");
    // The default of the group has to wait for a connection.
    expect(actions.updateGroup).not.toHaveBeenCalled();
  });

  it("goes on with the next one", async () => {
    const { editor, state, actions } = setUp();
    editor.set({ amount: "1", title: "Taxi", date: "2026-06-01" });
    const { id } = state().draft;
    await editor.save({ andNew: true });
    expect(state().draft).toMatchObject({
      ...{ amount: "", title: "", date: "2026-06-01", category: "transport" },
    });
    expect(state().draft.id).not.toBe(id);
    actions.writeDraft.mockClear();
    editor.stop(true);
    expect(actions.writeDraft).not.toHaveBeenCalled();
  });

  it("leaves a draft that still waits alone", async () => {
    const { editor, actions } = setUp({}, {}, kept(true));
    await editor.start();
    editor.set({ amount: "1" });
    await editor.save();
    expect(actions.writeDraft).not.toHaveBeenCalled();
  });

  it("can make the split the default, and undoes both", async () => {
    const { editor, actions, undo, id } = setUp();
    editor.set({ amount: "4", remember: true });
    editor.setMode("shares");
    editor.set({
      split: {
        ...editor.getState().draft.split,
        shares: { [ADA]: 3, [BEN]: 1 },
      },
    });
    const outcome = await editor.save();
    expect(actions.updateGroup).toHaveBeenCalledWith(id, {
      defaultSplit: {
        mode: "shares",
        values: { [ADA]: 3, [BEN]: 1, [MIA]: 0 },
      },
    });
    if (outcome.kind === "saved") await outcome.undo!();
    expect(undo.create).toHaveBeenCalled();
    expect(undo.group).toHaveBeenCalled();
    const plain = setUp();
    plain.editor.set({ amount: "4", remember: true });
    await plain.editor.save();
    expect(plain.actions.updateGroup).not.toHaveBeenCalled();
  });

  it("reports a failure", async () => {
    const { editor, state, actions } = setUp();
    editor.set({ amount: "1", repeat: { every: "week", end: null } });
    const fields = [{ path: "start", code: "range" }];
    actions.run.mockRejectedValueOnce({ code: "limit", fields });
    expect(await editor.save()).toEqual({
      kind: "failed",
      code: "limit",
      fields,
    });
    expect(state().isSaving).toBe(false);
    actions.run.mockRejectedValueOnce(new Error("?"));
    expect(await editor.save()).toEqual({
      ...{ kind: "failed", code: "internal", fields: [] },
    });
  });
});

describe("an expense that repeats", () => {
  const repeat = { every: "month", end: "2027-01-01" } as const;
  it("is made by its rule", async () => {
    const { editor, client, actions, settle, id } = setUp();
    editor.set({ amount: "9", title: "Rent", repeat, date: "2026-06-16" });
    editor.set({ photo: { kind: "local", blobId: "blob" } });
    const outcome = await editor.save();
    const [[, made]] = client.createRule.mock.calls as never as [
      [string, { id: string }],
    ];
    expect(made).toEqual({
      ...{ id: made.id, every: "month", end: "2027-01-01" },
      start: "2026-06-16",
      template: expect.objectContaining({ title: "Rent", amount: 900 }),
    });
    const first = occurrenceId(made.id, 0, "2026-06-16");
    expect(outcome).toMatchObject({
      ...{ kind: "saved", entryId: first },
      repeat: { every: "month", isLater: false },
    });
    expect(actions.createEntry).not.toHaveBeenCalled();
    expect(actions.setEntryImage).toHaveBeenCalledWith(
      id,
      first,
      expect.any(Blob),
    );
    if (outcome.kind === "saved") await outcome.undo!();
    await settle();
    expect(client.deleteRule).toHaveBeenCalledWith(id, made.id, 1);
    expect(actions.deleteEntries).toHaveBeenCalledWith(id, [first]);
  });

  it.each([
    [{ every: "month", end: null }, ["2026-04-01", "2026-05-01", "2026-06-01"]],
    [{ every: "month", end: "2026-05-01" }, ["2026-04-01", "2026-05-01"]],
  ] as const)("takes back all it has made since: %o", async (repeat, days) => {
    const { editor, client, actions, id, state } = setUp();
    editor.set({ amount: "9", repeat, date: "2026-04-01" });
    const { ruleId } = state().draft;
    const outcome = await editor.save();
    if (outcome.kind === "saved") await outcome.undo!();
    expect(client.deleteRule).toHaveBeenCalledWith(id, ruleId, 1);
    expect(actions.deleteEntries).toHaveBeenCalledExactlyOnceWith(
      id,
      days.map((day, k) => occurrenceId(ruleId, k, day)),
    );
  });

  it("says when it could not be taken back, and can try again", async () => {
    const { editor, client, actions } = setUp();
    editor.set({ amount: "9", repeat });
    const outcome = await editor.save();
    const undo = outcome.kind === "saved" ? outcome.undo! : null;
    client.deleteRule.mockRejectedValueOnce({ code: "network" });
    await expect(undo!()).rejects.toEqual({ code: "network" });
    expect(actions.deleteEntries).not.toHaveBeenCalled();
    await undo!();
    expect(actions.deleteEntries).toHaveBeenCalledOnce();
  });

  it("names the day when it starts too long ago", async () => {
    const { editor, client, state } = setUp();
    editor.set({ amount: "9", repeat, date: "2025-05-11" });
    client.createRule.mockRejectedValueOnce({
      code: "invalid",
      fields: [{ path: "from", code: "range" }],
    });
    const problem = { field: "date", code: "rules" };
    expect(await editor.save()).toEqual({ kind: "problem", problem });
    expect(state()).toMatchObject({ problem, isSaving: false });
  });

  /** The first try arrives, but its answer does not. */
  async function lost(change: Partial<Rule> = {}) {
    const all = setUp();
    all.editor.set({ amount: "9", title: "Rent", repeat, date: "2026-06-16" });
    const { ruleId } = all.state().draft;
    all.actions.run.mockRejectedValueOnce({ code: "network" });
    expect((await all.editor.save()).kind).toBe("failed");
    const stored = {
      ...{ id: ruleId, version: 1, start: "2026-06-16", next: "2026-07-16" },
      ...repeat,
      template: {
        ...{ payers: { [ADA]: 900 }, title: "Rent", note: "", amount: 900 },
        ...{ split: { members: [MIA, ADA, BEN], mode: "equal" } },
        category: all.state().draft.category,
      },
      ...change,
    };
    all.client.createRule.mockResolvedValueOnce({ rule: stored as never });
    return { ...all, ruleId };
  }

  it("is not made twice when the first answer was lost", async () => {
    const { editor, client, actions, ruleId } = await lost();
    expect(await editor.save()).toMatchObject({
      ...{ kind: "saved", entryId: occurrenceId(ruleId, 0, "2026-06-16") },
    });
    expect(client.createRule).toHaveBeenCalledTimes(1);
    expect(client.createRule.mock.calls[0]![1].id).toBe(ruleId);
    expect(client.deleteRule).not.toHaveBeenCalled();
    expect(actions.deleteEntries).not.toHaveBeenCalled();
  });

  it.each<[string, Partial<Rule>, number[]]>([
    ["every", { every: "week", next: "2026-06-23" }, [0]],
    ["start", { start: "2026-06-15", next: "2026-07-15" }, [0]],
    ["end", { end: "2026-08-01", next: null }, [0, 1]],
    ["what", { template: { title: "Car" } as never }, [0]],
  ])(
    "takes the place of a first try with another %s",
    async (_, change, made) => {
      const { editor, client, actions, ruleId, id, state } = await lost(change);
      const outcome = await editor.save();
      expect(client.deleteRule).toHaveBeenCalledWith(id, ruleId, 1);
      const start = change.start ?? "2026-06-16";
      const days = [start, "2026-07-16"];
      expect(actions.deleteEntries).toHaveBeenCalledWith(
        id,
        made.map((k) => occurrenceId(ruleId, k, days[k]!)),
      );
      const second = state().draft.ruleId;
      expect(second).not.toBe(ruleId);
      expect(client.createRule).toHaveBeenLastCalledWith(
        id,
        expect.objectContaining({ id: second, ...repeat }),
      );
      expect(outcome).toMatchObject({
        entryId: occurrenceId(second, 0, "2026-06-16"),
      });
    },
  );

  it("starts anew with every draft", async () => {
    const { editor, state } = setUp();
    editor.set({ amount: "9", repeat });
    const { ruleId } = state().draft;
    await editor.save({ andNew: true });
    expect(state().draft.ruleId).not.toBe(ruleId);
    // A draft that an earlier version has left.
    const old = kept(false);
    delete (old.draft as Partial<typeof old.draft>).ruleId;
    const again = setUp({}, {}, old);
    await again.editor.start();
    expect(again.state().draft.ruleId).toMatch(/^[0-9A-Z]{26}$/);
  });

  it("has nothing to show yet when it starts later", async () => {
    const { editor, actions, settle } = setUp();
    editor.set({ amount: "9", repeat, date: "2026-06-17" });
    editor.set({ photo: { kind: "local", blobId: "blob" } });
    const outcome = await editor.save();
    expect(outcome).toMatchObject({ repeat: { isLater: true } });
    expect(actions.setEntryImage).not.toHaveBeenCalled();
    if (outcome.kind === "saved") await outcome.undo!();
    await settle();
    expect(actions.deleteEntries).not.toHaveBeenCalled();
  });
});

describe("saving changes", () => {
  const open = (change: Partial<Entry> = {}, world: Partial<World> = {}) =>
    setUp({ entryId: "e1" }, { entries: [entry(change)], ...world });
  it("sends the version it was made from", async () => {
    const { editor, actions, undo, id } = open();
    editor.set({ title: "Lunch" });
    const outcome = await editor.save();
    expect(outcome).toMatchObject({
      isNew: false,
      entryId: "e1",
      repeat: null,
    });
    expect(actions.updateEntry).toHaveBeenCalledWith(
      id,
      "e1",
      expect.objectContaining({ title: "Lunch", version: 1 }),
    );
    expect(actions.setEntryImage).not.toHaveBeenCalled();
    expect(actions.writeLast).not.toHaveBeenCalled();
    expect(actions.writeDraft).toHaveBeenLastCalledWith("e1", null);
    if (outcome.kind === "saved") await outcome.undo!();
    expect(undo.update).toHaveBeenCalled();
  });

  it("needs a connection", async () => {
    const { editor, world } = open();
    editor.setWorld({ ...world, isOnline: false });
    editor.set({ title: "Lunch" });
    expect(await editor.save()).toEqual({ kind: "offline" });
  });

  it("sends nothing when nothing has changed", async () => {
    const { editor, actions } = open({ imageId: "i" });
    expect(await editor.save()).toMatchObject({ kind: "saved", undo: null });
    expect(actions.updateEntry).not.toHaveBeenCalled();
    expect(actions.setEntryImage).not.toHaveBeenCalled();
  });

  it("changes and removes the photo", async () => {
    const { editor, actions, id } = open({ imageId: "i" });
    editor.set({ photo: null });
    await editor.save();
    expect(actions.setEntryImage).toHaveBeenLastCalledWith(id, "e1", null);
    const other = open({ imageId: "i" });
    other.editor.set({ photo: { kind: "local", blobId: "b" } });
    const outcome = await other.editor.save();
    expect(other.actions.setEntryImage.mock.calls).toEqual([
      [other.id, "e1", expect.any(Blob)],
    ]);
    if (outcome.kind === "saved") await outcome.undo!();
    expect(other.undo.image).toHaveBeenCalled();
  });

  it("changes the rule too, except for its note", async () => {
    const { editor, client, settle, id } = open({ ruleId: "r" });
    editor.set({ title: "Rent", note: "This month only" });
    const outcome = await editor.save({ allFuture: true });
    expect(client.updateRule).toHaveBeenCalledWith(id, "r", {
      ...{ version: 3, every: "month", start: TODAY, end: null },
      status: "active",
      template: expect.objectContaining({ title: "Rent", note: "Old note" }),
    });
    if (outcome.kind === "saved") await outcome.undo!();
    await settle();
    expect(client.updateRule).toHaveBeenCalledTimes(2);
    expect(client.updateRule).toHaveBeenLastCalledWith(
      ...[id, "r", expect.objectContaining({ template: { note: "Old note" } })],
    );
    const only = open({ ruleId: "r" });
    only.editor.set({ title: "Rent" });
    await only.editor.save();
    expect(only.client.updateRule).not.toHaveBeenCalled();
  });

  it("does without a rule that has ended", async () => {
    const { editor, client, actions, rule } = open({ ruleId: "r" });
    rule.status = "ended";
    editor.set({ title: "Rent" });
    expect((await editor.save({ allFuture: true })).kind).toBe("saved");
    expect(client.updateRule).not.toHaveBeenCalled();
    expect(actions.updateEntry).toHaveBeenCalled();
    const gone = open({ ruleId: "x" });
    gone.editor.set({ title: "Rent" });
    expect((await gone.editor.save({ allFuture: true })).kind).toBe("saved");
    expect(gone.client.updateRule).not.toHaveBeenCalled();
  });

  it.each([
    ["2026-06-10", TODAY],
    ["2026-06-15", "2026-06-16"],
  ])("makes an expense of %s repeat from %s on", async (date, from) => {
    const { editor, client, actions, settle } = open({ date });
    editor.set({ repeat: { every: "week", end: null } });
    const outcome = await editor.save();
    expect(client.createRule.mock.calls[0]![1]).toMatchObject({
      start: date,
      from,
    });
    expect(outcome).toMatchObject({
      ...{ entryId: "e1", repeat: { every: "week", isLater: false } },
    });
    if (outcome.kind === "saved") await outcome.undo!();
    await settle();
    expect(client.deleteRule).toHaveBeenCalled();
    expect(actions.deleteEntries).not.toHaveBeenCalled();
  });

  it("takes back what the rule has made today, but not the expense itself", async () => {
    const { editor, actions, state, id } = open({ date: "2026-06-08" });
    editor.set({ repeat: { every: "week", end: null } });
    const { ruleId } = state().draft;
    const outcome = await editor.save();
    if (outcome.kind === "saved") await outcome.undo!();
    expect(actions.deleteEntries).toHaveBeenCalledExactlyOnceWith(id, [
      occurrenceId(ruleId, 1, TODAY),
    ]);
  });

  it("says when the rule could not be changed back", async () => {
    const { editor, client } = open({ ruleId: "r" });
    editor.set({ title: "Rent" });
    const outcome = await editor.save({ allFuture: true });
    client.updateRule.mockRejectedValueOnce({ code: "network" });
    await expect(
      outcome.kind === "saved" && outcome.undo!(),
    ).rejects.toMatchObject({ code: "network" });
  });
});
