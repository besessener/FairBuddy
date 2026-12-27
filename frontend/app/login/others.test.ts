import { beforeEach, expect, it, vi } from "vitest";

import { AuthError } from "../lib/auth/errors";
import type { Session } from "../lib/auth/session";
import { othersAfter } from "./others";

const PASSWORD = "correct horse battery";

let passkeys: { id: string }[];
const removePasskey = vi.fn(async (_token: string, gone: string) => {
  passkeys = passkeys.filter(({ id }) => id !== gone);
});
const cognito = { listPasskeys: async () => passkeys, removePasskey };
const run = vi.fn(
  async (call: (api: typeof cognito, token: string) => unknown) =>
    call(cognito, "token"),
);
const renew = vi.fn(async (): Promise<void> => undefined);
const session = { run, renew } as unknown as Session;
const after = (isNew: boolean, isAlone = true) =>
  othersAfter(session, { password: PASSWORD, isNew, isAlone });

beforeEach(() => {
  vi.clearAllMocks();
  passkeys = [{ id: "one" }, { id: "two" }];
});

it("leaves the passkeys of an account that was in use", async () => {
  expect(await after(false)).toEqual({ count: 2, isAlone: true });
  expect(await after(false, false)).toEqual({ count: 2, isAlone: false });
  expect(removePasskey).not.toHaveBeenCalled();
  expect(renew).not.toHaveBeenCalled();
});

it.each([true, false])(
  "removes those of a stranger, and then their sessions, alone before: %s",
  async (wasAlone) => {
    renew.mockImplementationOnce(async () => expect(passkeys).toEqual([]));
    expect(await after(true, wasAlone)).toEqual({ count: 0, isAlone: true });
    expect(removePasskey).toHaveBeenCalledWith("token", "one");
    expect(renew).toHaveBeenCalledWith(PASSWORD, true);
  },
);

it("ends their sessions also without a passkey, and where those are off", async () => {
  passkeys = [];
  expect(await after(true)).toEqual({ count: 0, isAlone: true });
  run.mockRejectedValueOnce(new AuthError("passkeyOff"));
  expect(await after(true, false)).toEqual({ count: 0, isAlone: true });
  expect(renew).toHaveBeenCalledTimes(2);
});

it("tells what is left when that fails", async () => {
  renew.mockRejectedValueOnce(new AuthError("offline"));
  expect(await after(true)).toEqual({ count: 0, isAlone: false });
  passkeys = [{ id: "one" }];
  removePasskey.mockRejectedValueOnce(new AuthError("offline"));
  expect(await after(true)).toEqual({ count: 1, isAlone: false });
});

it("counts one that came in between", async () => {
  renew.mockImplementationOnce(async () => {
    passkeys = [{ id: "three" }];
  });
  expect(await after(true)).toEqual({ count: 1, isAlone: true });
});
