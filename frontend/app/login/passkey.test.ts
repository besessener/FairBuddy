import { expect, it, vi } from "vitest";

import type { Session } from "../lib/auth/session";

const session = {} as Session;
const { signal } = new AbortController();

it("signs in, and has no connection when the code cannot be loaded", async () => {
  const signIn = vi.fn(async () => undefined);
  const passkeysOf = vi.fn(() => ({ signIn }));
  vi.doMock("../lib/auth/passkey", () => ({ passkeysOf }));
  const { signInWithPasskey } = await import("./passkey");
  await signInWithPasskey(session, "ada@example.com", true, signal);
  expect(passkeysOf).toHaveBeenCalledWith(session);
  expect(signIn).toHaveBeenCalledWith("ada@example.com", true, signal);

  vi.resetModules();
  vi.doMock("../lib/auth/passkey", () => {
    throw new Error("404");
  });
  await expect(
    signInWithPasskey(session, "ada@example.com", true, signal),
  ).rejects.toMatchObject({ code: "offline" });
});
