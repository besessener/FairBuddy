import { expect, it, vi } from "vitest";

import type { Session } from "../lib/auth/session";

const session = {} as Session;
const { signal } = new AbortController();

it("signs in, and has no connection when the code cannot be loaded", async () => {
  const signIn = vi.fn(async () => undefined);
  const passkeysOf = vi.fn(() => ({ signIn }));
  vi.doMock("../lib/auth/passkey", () => ({ passkeysOf }));
  const { signInWithPasskey } = await import("./passkey");
  const onAgain = () => undefined;
  await signInWithPasskey(session, "", true, signal, onAgain);
  await signInWithPasskey(session, "", true, signal, onAgain);
  // The same one, because it knows what was chosen the first time.
  expect(passkeysOf).toHaveBeenCalledExactlyOnceWith(session);
  expect(signIn).toHaveBeenCalledTimes(2);
  expect(signIn).toHaveBeenLastCalledWith("", true, signal, onAgain);

  vi.resetModules();
  vi.doMock("../lib/auth/passkey", () => {
    throw new Error("404");
  });
  await expect(
    signInWithPasskey(session, "ada@example.com", true, signal),
  ).rejects.toMatchObject({ code: "offline" });
});
