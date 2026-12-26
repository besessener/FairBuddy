import { beforeEach, describe, expect, it, vi } from "vitest";

import * as memory from "../../lib/pushMemory";

const strip = vi.hoisted(() => ({ PushStrip: () => null }));
vi.mock("./PushStrip", () => strip);
vi.mock("../../lib/pushMemory", () => ({
  answerPush: vi.fn(),
  hasAnsweredPush: vi.fn(() => false),
  pushState: vi.fn(() => "off"),
}));

/** As in a tab that was just opened. */
async function visit() {
  vi.resetModules();
  return import("./offer");
}

beforeEach(() => void vi.clearAllMocks());

describe("the offer of notifications", () => {
  it("is there once the activity has asked for it", async () => {
    const { offeredStrip, preparePush } = await visit();
    expect(offeredStrip()).toBeNull();
    await preparePush();
    expect(offeredStrip()).toBe(strip.PushStrip);
  });

  it.each(["none", "install", "blocked", "visit", "on"] as const)(
    "goes away when the state is %s",
    async (state) => {
      const { offeredStrip, preparePush } = await visit();
      await preparePush();
      vi.mocked(memory.pushState).mockReturnValueOnce(state);
      await preparePush();
      expect(offeredStrip()).toBeNull();
    },
  );

  it("does not come back after an answer", async () => {
    const { offeredStrip, preparePush } = await visit();
    vi.mocked(memory.hasAnsweredPush).mockReturnValueOnce(true);
    await preparePush();
    expect(offeredStrip()).toBeNull();
  });

  it("ends for good", async () => {
    const { endOffer, offeredStrip, preparePush } = await visit();
    await preparePush();
    endOffer();
    expect(offeredStrip()).toBeNull();
    expect(memory.answerPush).toHaveBeenCalledTimes(1);
  });

  it("is missed by nobody when it cannot be loaded", async () => {
    vi.doMock("./PushStrip", () => {
      throw new Error("offline");
    });
    const { offeredStrip, preparePush } = await visit();
    await preparePush();
    expect(offeredStrip()).toBeNull();
  });
});
