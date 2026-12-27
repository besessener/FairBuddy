import { randomUUID } from "node:crypto";

import { type Cognito, createCognito } from "../../app/lib/auth/cognito";
import type { ApiClient, Entry, Group } from "../../app/lib/client";
import { createHttpApi } from "../../app/lib/data/http";
import { ulid } from "../../app/lib/ulid";
import { stored } from "./test";

export const API = "http://localhost:4174";
/** The local service takes this one for every address. */
export const CODE = "123456";
export const PASSWORD = "violet harbour tram 42";

export const newEmail = (name: string) =>
  `${name.toLowerCase()}-${randomUUID()}@example.com`;

export interface Person {
  name: string;
  email: string;
  api: ApiClient;
  cognito: Cognito;
  accessToken: string;
  /** The storage of a browser in which this person is signed in. */
  signedIn: ReturnType<typeof stored>;
}

/** Somebody with an account and a profile, made without the interface. */
export async function newPerson(name: string, baseUrl = API): Promise<Person> {
  const cognito = createCognito(`${baseUrl}/auth`, "tests");
  const email = newEmail(name);
  await cognito.signUp(email, PASSWORD);
  await cognito.confirm(email, CODE);
  // Each session has its own tokens: they change with every use.
  const [mine, browser] = await Promise.all([
    cognito.signIn(email, PASSWORD),
    cognito.signIn(email, PASSWORD),
  ]);
  const api = createHttpApi({
    baseUrl,
    getToken: async () => mine.accessToken,
    onReach: () => undefined,
    now: Date.now,
  });
  await api.putProfile({
    name,
    emoji: "🦊",
    color: "sky",
    imageId: null,
    currency: "EUR",
    hidden: [],
  });
  const signedIn = stored({
    "fairbuddy.session": { v: 1, refreshToken: browser.refreshToken },
  });
  return { name, email, api, cognito, accessToken: mine.accessToken, signedIn };
}

export function newGroup(
  { api, name }: Person,
  group: string,
  spots: string[] = [],
): Promise<Group> {
  return api.createGroup({
    id: ulid(),
    name: group,
    emoji: "🏕️",
    color: "mint",
    currency: "EUR",
    me: { id: ulid(), name },
    members: spots.map((spot) => ({ id: ulid(), name: spot })),
  });
}

export async function joinGroup(
  { api, name }: Person,
  host: Person,
  groupId: string,
): Promise<void> {
  const { code } = await host.api.getInvite(groupId, false);
  await api.joinInvite(code, { new: { id: ulid(), name } });
}

/** Paid by this person and split equally among everybody in the group. */
export async function newExpense(
  { api }: Person,
  id: string,
  amount: number,
  title: string,
): Promise<Entry> {
  const { me, members, currency } = (await api.getGroup(id))!.group;
  const { entry } = await api.createEntry(id, {
    id: ulid(),
    kind: "expense",
    title,
    category: "other",
    note: "",
    date: new Date().toISOString().slice(0, 10),
    amount,
    currency,
    rate: null,
    baseAmount: amount,
    payers: { [me]: amount },
    split: { mode: "equal", members: members.map((member) => member.id) },
    method: null,
  });
  return entry;
}

/** Cash from this person that the other one has not confirmed yet. */
export async function newPayment(
  { api }: Person,
  id: string,
  to: string,
  amount: number,
): Promise<Entry> {
  const { me, members, currency } = (await api.getGroup(id))!.group;
  const payee = members.find(({ name }) => name === to)!;
  const { entry } = await api.createEntry(id, {
    id: ulid(),
    kind: "payment",
    title: "",
    category: null,
    note: "",
    date: new Date().toISOString().slice(0, 10),
    amount,
    currency,
    rate: null,
    baseAmount: amount,
    payers: { [me]: amount },
    split: { mode: "exact", values: { [payee.id]: amount } },
    method: "cash",
  });
  return entry;
}
