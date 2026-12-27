import { expect, it, vi } from "vitest";

import type { Cognito, Tokens } from "../lib/auth/cognito";
import { AuthError } from "../lib/auth/errors";
import type { Session } from "../lib/auth/session";
import { choosePassword } from "./startPassword";

const EMAIL = "ada@example.com";
const START = "from the email";
const OWN = "correct horse battery";
const TOKENS: Tokens = {
  accessToken: "access",
  refreshToken: "refresh",
  expiresInMs: 1,
};

/** Signs in with whatever `choosePassword` gets from this. */
function choose(cognito: Partial<Cognito>) {
  const enter = vi.fn<Session["enter"]>(async (ask) => {
    expect(await ask(cognito as Cognito)).toBe(TOKENS);
  });
  const session = { enter } as unknown as Session;
  const done = choosePassword(session, ` Ada@example.com`, START, OWN, true);
  return { done, enter };
}

it("answers the sign-in with the start password", async () => {
  const askNewPassword = vi.fn(async () => "waiting");
  const answerNewPassword = vi.fn(async () => TOKENS);
  const { done, enter } = choose({ askNewPassword, answerNewPassword });
  await done;
  expect(askNewPassword).toHaveBeenCalledWith(EMAIL, START);
  expect(answerNewPassword).toHaveBeenCalledWith(EMAIL, "waiting", OWN);
  expect(enter).toHaveBeenCalledWith(expect.anything(), true);
});

it("signs in when the first try got through, but its answer did not", async () => {
  const signIn = vi.fn(async () => TOKENS);
  const askNewPassword = async () => {
    throw new AuthError("credentials");
  };
  await choose({ askNewPassword, signIn }).done;
  expect(signIn).toHaveBeenCalledWith(EMAIL, OWN);
});

it("passes everything else on", async () => {
  const signIn = vi.fn();
  const askNewPassword = async () => {
    throw new AuthError("offline");
  };
  await expect(choose({ askNewPassword, signIn }).done).rejects.toMatchObject({
    code: "offline",
  });
  expect(signIn).not.toHaveBeenCalled();
});
