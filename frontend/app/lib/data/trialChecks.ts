import type {
  AppState,
  EntryInput,
  FieldError,
  Group,
  GroupInput,
  GroupPatch,
  NewMember,
  PaymentDetailsInput,
  Profile,
} from "../client";
import { isCurrency } from "../domain/currencyList";
import { isUlid } from "../domain/ids";
import { COLORS, LIMITS } from "../domain/limits";
import { splitError } from "../domain/split";
import { checkText, type TextFieldName } from "../domain/text";
import { needsBic } from "../payments/bank";
import { checkPaymentField, type PaymentField } from "../payments/details";
import { ApiError } from "./retry";
import { knownMember, without } from "./rules";

const MAX_HIDDEN = 500;
const MAX_KEY = 80;

export function fail(status: number, code: ApiError["code"]): ApiError {
  return new ApiError(status, code);
}
export const notFound = () => fail(404, "not_found");
export function limitReached(what: "groups" | "members" | "entries" | "rules") {
  const fields: FieldError[] = [{ path: "", code: what }];
  return new ApiError(409, "limit_reached", { fields });
}
export function invalid(fields: FieldError[]): ApiError {
  return new ApiError(422, "invalid", { fields });
}

/** Collects what is wrong and returns the normalised texts. */
export class Checker {
  private readonly fields: FieldError[] = [];

  add(path: string, code: FieldError["code"] | null): void {
    if (code) this.fields.push({ path, code });
  }
  text(path: string, field: TextFieldName, text: string): string {
    return this.take(path, checkText(field, text));
  }
  detail(path: string, field: PaymentField, text: string): string {
    return this.take(path, checkPaymentField(field, text));
  }
  id(path: string, id: string): void {
    if (!isUlid(id)) this.add(path, "format");
  }
  color(path: string, color: string): void {
    if (!COLORS.some((known) => known === color)) this.add(path, "format");
  }
  currency(path: string, currency: string): void {
    if (!isCurrency(currency)) this.add(path, "format");
  }
  done(): void {
    if (this.fields.length > 0) throw invalid(this.fields);
  }
  private take(
    path: string,
    checked: { value: string } | { error: FieldError["code"] },
  ): string {
    if ("value" in checked) return checked.value;
    this.add(path, checked.error);
    return "";
  }
}

export function clean<E extends Pick<EntryInput, "title" | "note" | "split">>(
  input: E,
): E {
  const text = (value: string) => value.normalize("NFC").trim();
  const { split } = input;
  return {
    ...input,
    title: text(input.title),
    note: text(input.note),
    split:
      split.mode === "items"
        ? {
            ...split,
            items: split.items.map((item) => ({
              ...item,
              name: text(item.name),
            })),
          }
        : split,
  };
}

export function checkSpot(
  checker: Checker,
  { id, name, known }: NewMember,
  path: string,
  groups: AppState["groups"],
): NewMember {
  checker.id(`${path}id`, id);
  const member = { id, name: checker.text(`${path}name`, "name", name) };
  if (!known) return member;
  if (!knownMember({ id, name, known }, groups)) {
    checker.add(`${path}known`, "known_person");
  }
  return { ...member, known };
}

export function checkDetails(input: PaymentDetailsInput): PaymentDetailsInput {
  const checker = new Checker();
  const { paypal, bank, other } = input;
  const checked: PaymentDetailsInput = {
    paypal: paypal && {
      handle: checker.detail("paypal.handle", "handle", paypal.handle),
    },
    bank: bank && {
      name: checker.detail("bank.name", "accountName", bank.name),
      iban: checker.detail("bank.iban", "iban", bank.iban),
      bic: bank.bic && checker.detail("bank.bic", "bic", bank.bic),
    },
    other: other && {
      text: checker.detail("other.text", "other", other.text),
    },
  };
  if (checked.bank && needsBic(checked.bank.iban) && !checked.bank.bic) {
    checker.add("bank.bic", "bic_required");
  }
  checker.done();
  return checked;
}

export function checkId(id: string, prefix = ""): void {
  if (!isUlid(id)) throw invalid([{ path: `${prefix}id`, code: "format" }]);
}

export function checkPatch(
  patch: GroupPatch,
  group: Group,
): Omit<GroupPatch, "version"> {
  const checked = without(patch, "version");
  const checker = new Checker();
  if (checked.name !== undefined) {
    checked.name = checker.text("name", "groupName", checked.name);
  }
  if (checked.emoji !== undefined) {
    checked.emoji = checker.text("emoji", "emoji", checked.emoji);
  }
  if (checked.color) checker.color("color", checked.color);
  if (checked.currency) checker.currency("currency", checked.currency);
  const split = checked.defaultSplit;
  if (split && split.mode !== "equal") {
    const path = "defaultSplit.values";
    checker.add(path, splitError(split, 0)?.code ?? null);
    for (const id of Object.keys(split.values)) {
      const spot = group.members.find((member) => member.id === id);
      if (!spot) checker.add(path, "unknown_member");
      else if (spot.archived) checker.add(path, "archived_member");
    }
  }
  checker.done();
  return checked;
}

export function checkProfile(input: Profile): Profile {
  const checker = new Checker();
  const profile: Profile = {
    ...input,
    name: checker.text("name", "name", input.name),
    emoji: checker.text("emoji", "emoji", input.emoji),
  };
  checker.color("color", input.color);
  checker.currency("currency", input.currency);
  const isTooMuch =
    input.hidden.length > MAX_HIDDEN ||
    input.hidden.some((key) => Array.from(key).length > MAX_KEY);
  checker.add("hidden", isTooMuch ? "length" : null);
  checker.done();
  return profile;
}

export function checkGroup(
  input: GroupInput,
  groups: AppState["groups"],
): GroupInput {
  const checker = new Checker();
  checker.id("id", input.id);
  checker.color("color", input.color);
  checker.currency("currency", input.currency);
  const checked = {
    ...input,
    name: checker.text("name", "groupName", input.name),
    emoji: checker.text("emoji", "emoji", input.emoji),
    me: checkSpot(checker, input.me, "me.", groups),
    members: input.members.map((member, index) =>
      checkSpot(checker, member, `members.${index}.`, groups),
    ),
  };
  const ids = [checked.me, ...checked.members].map(({ id }) => id);
  if (new Set(ids).size < ids.length) checker.add("members", "format");
  if (ids.length > LIMITS.activeMembers) checker.add("members", "length");
  checker.done();
  return checked;
}
