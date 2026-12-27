import type { Page } from "@playwright/test";

import type { Cognito, Tokens } from "../../app/lib/auth/cognito";
import type { App } from "./app";
import { type Person, PASSWORD } from "./people";

/** The face, the finger or the code of the device, played by Chromium. */
export class Authenticator {
  private constructor(
    private readonly send: (
      method: string,
      params?: object,
    ) => Promise<Record<string, unknown>>,
    private readonly authenticatorId: string,
  ) {}

  static async plugInto(page: Page): Promise<Authenticator> {
    const client = await page.context().newCDPSession(page);
    const send = client.send.bind(client) as Authenticator["send"];
    await send("WebAuthn.enable");
    const { authenticatorId } = await send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    return new Authenticator(send, authenticatorId as string);
  }

  /** False: the wrong finger, or somebody who changes their mind. */
  async recognises(isUserVerified: boolean): Promise<void> {
    const { authenticatorId } = this;
    await this.send("WebAuthn.setUserVerified", {
      authenticatorId,
      isUserVerified,
    });
  }

  /** False: the question stays open until somebody answers it. */
  async answers(enabled: boolean): Promise<void> {
    const { authenticatorId } = this;
    await this.send("WebAuthn.setAutomaticPresenceSimulation", {
      authenticatorId,
      enabled,
    });
  }

  async stored(): Promise<number> {
    const { credentials } = await this.send("WebAuthn.getCredentials", {
      authenticatorId: this.authenticatorId,
    });
    return (credentials as unknown[]).length;
  }
}

/** As if the device had a sensor, in browsers of tests that have none. For screens, not for signing in. */
export const pretendSensor = (page: Page) =>
  page.addInitScript(() => {
    const able = { value: async () => true, configurable: true };
    window.PublicKeyCredential ??=
      class {} as unknown as typeof PublicKeyCredential;
    Object.defineProperty(
      window.PublicKeyCredential,
      "isUserVerifyingPlatformAuthenticatorAvailable",
      able,
    );
  });

/** A browser that knows no passkeys, as a web view can be. */
export const withoutPasskeys = (page: Page) =>
  page.addInitScript(() =>
    Reflect.deleteProperty(window, "PublicKeyCredential"),
  );

const encoded = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const origin = "http://localhost:4173";

/** A passkey of another device. The local service does not look at signatures. */
export async function givePasskey(
  { cognito, accessToken }: Pick<Person, "cognito" | "accessToken">,
  id: string,
): Promise<void> {
  const { challenge } = await cognito.startPasskey(accessToken);
  await cognito.addPasskey(accessToken, {
    id,
    rawId: id,
    type: "public-key",
    authenticatorAttachment: "platform",
    clientExtensionResults: {},
    response: {
      attestationObject: "",
      clientDataJSON: encoded({ type: "webauthn.create", challenge, origin }),
      transports: ["internal"],
    },
  });
}

/** Another device comes in with the passkey that `givePasskey` made. */
export async function signInWithPasskey(
  cognito: Cognito,
  email: string,
  id: string,
): Promise<Tokens> {
  const asked = await cognito.askPasskey(email);
  const { challenge } = asked!.options;
  return cognito.answerPasskey(email, asked!.session, {
    id,
    rawId: id,
    type: "public-key",
    clientExtensionResults: {},
    response: {
      authenticatorData: "",
      clientDataJSON: encoded({ type: "webauthn.get", challenge, origin }),
      signature: "",
    },
  });
}

export async function signInWithPassword(
  app: App,
  email: string,
  password = PASSWORD,
): Promise<void> {
  const { page } = app;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await app.press("Sign in", page.getByRole("main")).click();
}
