import type { Entry, Group, Minor } from "../../app/lib/client";
import {
  DEMO_ENTRY,
  DEMO_FLAT,
  DEMO_GROUP,
  demoGroups,
} from "../../app/lib/demo";
import { transfers } from "../../app/lib/domain/transfers";
import { balancesOf } from "../../app/lib/balances";
import { createFormat } from "../../app/lib/i18n/format";
import { groupUrl, type GroupUrl } from "../../app/lib/urls";

export { DEMO_ENTRY, DEMO_FLAT };

const format = createFormat("en-US");
export const money = (amount: Minor, currency = "EUR", signed = false) =>
  format.money(amount, currency, signed);

const [first] = demoGroups();
export const lisbon: Group = first!.group;
export const entries: Entry[] = first!.entries;

export const nameOf = (id: string, group = lisbon) =>
  group.members.find((member) => member.id === id)!.name;
export const memberCalled = (name: string, group = lisbon) =>
  group.members.find((member) => member.name === name)!;
export const entryCalled = (title: string) =>
  entries.find((entry) => entry.title === title)!;

/** The fewest payments of the example, and the one that I have to make. */
const payments = transfers(balancesOf(lisbon));
export const myPayment = payments.find(({ from }) => from === lisbon.me)!;

/** The address of a group, relative to the start of the site. */
export function groupPath(url: GroupUrl): string {
  const address = groupUrl(url);
  return address.slice(address.indexOf("group/"));
}

/** An address inside the example group. */
export const demo = (url: Partial<GroupUrl> = {}): string =>
  `${groupPath({ g: DEMO_GROUP, ...url })}&demo=1`;
