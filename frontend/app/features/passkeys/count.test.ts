import { expect, it, vi } from "vitest";

import { AuthError } from "../../lib/auth/errors";
import type { Session } from "../../lib/auth/session";
import { countPasskeys } from "./count";

const listPasskeys = vi.fn(async (): Promise<unknown[]> => [{}, {}]);
const run = vi.fn((call: (cognito: object, token: string) => unknown) =>
  call({ listPasskeys }, "token"),
);
const session = { run } as unknown as Session;

it("counts the passkeys of the account", async () => {
  expect(await countPasskeys(session)).toBe(2);
  expect(listPasskeys).toHaveBeenCalledWith("token");
  listPasskeys.mockResolvedValueOnce([]);
  expect(await countPasskeys(session)).toBe(0);
});

it("tells none from not knowing", async () => {
  run.mockRejectedValueOnce(new AuthError("offline"));
  expect(await countPasskeys(session)).toBeNull();
  run.mockRejectedValueOnce(new AuthError("passkeyOff"));
  expect(await countPasskeys(session)).toBe(0);
});
