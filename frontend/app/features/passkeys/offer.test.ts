import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Group } from "../../lib/client";
import * as memory from "../../lib/auth/passkeyMemory";

const strip = vi.hoisted(() => ({ PasskeyStrip: () => null }));
const state = vi.hoisted(() => ({
  status: "signed-in",
  stays: true,
  user: "ada",
}));
vi.mock("./PasskeyStrip", () => strip);
vi.mock("../../lib/auth/session", () => ({
  session: { getState: () => state },
}));
vi.mock("../../lib/auth/passkeyMemory");

const isAble = vi.fn(async () => true);
const group = (toConfirm = 0) => ({ toConfirm }) as Group;
const known = (user: string) => ({ user, email: "a@b.c", passkeys: [] });

/** A fresh visit. */
async function visit() {
  vi.resetModules();
  return import("./offer");
}

beforeEach(() => {
  vi.stubGlobal("PublicKeyCredential", {
    isUserVerifyingPlatformAuthenticatorAvailable: isAble,
  });
  state.status = "signed-in";
  state.stays = true;
  isAble.mockReset().mockResolvedValue(true);
  vi.mocked(memory.canUsePasskeys).mockReturnValue(true);
  vi.mocked(memory.hasDeclinedPasskey).mockReturnValue(false);
  vi.mocked(memory.knownPasskey).mockReturnValue(null);
  vi.mocked(memory.declinePasskey).mockReset();
});
afterEach(() => vi.unstubAllGlobals());

describe("the offer", () => {
  it("is there after the page for signing in, and only then", async () => {
    const { offerFor, prepareOffer } = await visit();
    expect(offerFor([group()])).toBeNull();
    await prepareOffer();
    expect(offerFor([group()])).toBe(strip.PasskeyStrip);
  });

  it("is not for a device that cannot do it", async () => {
    const { offerFor, prepareOffer } = await visit();
    isAble.mockResolvedValueOnce(false);
    await prepareOffer();
    expect(offerFor([group()])).toBeNull();
    isAble.mockRejectedValueOnce(new Error("broken"));
    await prepareOffer();
    expect(offerFor([group()])).toBeNull();
  });

  it("asks nothing where passkeys do not work, or after “Not now”", async () => {
    const { offerFor, prepareOffer } = await visit();
    vi.mocked(memory.canUsePasskeys).mockReturnValueOnce(false);
    await prepareOffer();
    vi.mocked(memory.hasDeclinedPasskey).mockReturnValueOnce(true);
    await prepareOffer();
    expect(isAble).not.toHaveBeenCalled();
    expect(offerFor([group()])).toBeNull();
  });

  it("waits for what is more important", async () => {
    const { offerFor, isBusy, prepareOffer } = await visit();
    await prepareOffer();
    expect(offerFor([])).toBeNull();
    expect(offerFor([group(), group(1)])).toBeNull();
    expect(isBusy([group(), group(1)])).toBe(true);
    expect(isBusy([group()])).toBe(false);
    state.status = "signed-out";
    expect(offerFor([group()])).toBeNull();
  });

  it("is not for a device that may belong to somebody else", async () => {
    const { offerFor, prepareOffer } = await visit();
    await prepareOffer();
    state.stays = false;
    expect(offerFor([group()])).toBeNull();
  });

  it("is not for whoever has a passkey on this device", async () => {
    const { offerFor, prepareOffer } = await visit();
    await prepareOffer();
    vi.mocked(memory.knownPasskey).mockReturnValueOnce(known("ada"));
    expect(offerFor([group()])).toBeNull();
    vi.mocked(memory.knownPasskey).mockReturnValueOnce(known("ben"));
    expect(offerFor([group()])).toBe(strip.PasskeyStrip);
  });

  it.each([true, false])("ends, declined: %s", async (declined) => {
    const { endOffer, offerFor, prepareOffer } = await visit();
    await prepareOffer();
    endOffer(declined);
    expect(offerFor([group()])).toBeNull();
    expect(memory.declinePasskey).toHaveBeenCalledTimes(declined ? 1 : 0);
  });
});
