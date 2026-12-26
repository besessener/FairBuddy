import type { ApiErrorCode, FieldError, MutationKind } from "../client";
import { defineMessages } from "./core";

export const errors = defineMessages(
  {
    failed: "That didn't work. Please try again.",
    ownerOnly: "Only the owner can do this.",
    groupFull: "This group is full.",
    personFull:
      "This person can't be added to another group right now. Send an invite link instead.",
    limit: "The limit is reached. Nothing more fits here.",
    currencyLocked: "The currency is fixed once there are expenses.",
    currencyChanged: "The group uses another currency now.",
    spotTaken: "Someone just took this spot.",
    noAccess: "You are not in this group, or it no longer exists.",
  },
  {
    failed: "Das hat nicht geklappt. Bitte versuch es noch einmal.",
    ownerOnly: "Das kann nur die Person, der die Gruppe gehört.",
    groupFull: "Diese Gruppe ist voll.",
    personFull:
      "Diese Person kann gerade in keine weitere Gruppe aufgenommen werden. Schick ihr stattdessen einen Einladungslink.",
    limit: "Das Limit ist erreicht. Hier passt nichts mehr hinein.",
    currencyLocked: "Die Währung steht fest, sobald es Ausgaben gibt.",
    currencyChanged: "Die Gruppe hat jetzt eine andere Währung.",
    spotTaken: "Diesen Platz hat gerade jemand übernommen.",
    noAccess: "Du bist nicht in dieser Gruppe, oder es gibt sie nicht mehr.",
  },
);

/** The text for an API error. `account_deleted` never gets here: it signs out. */
export function errorKey(
  code: ApiErrorCode,
  fields: readonly FieldError[] = [],
  /** What was not saved, for an item of the queue. */
  kind?: MutationKind,
): keyof typeof errors.en {
  switch (code) {
    case "owner_only":
      return "ownerOnly";
    case "limit_reached":
      if (fields.some(({ path }) => path === "known")) return "personFull";
      return fields.some((field) => field.code === "members")
        ? "groupFull"
        : "limit";
    case "currency_locked":
      return kind === "entry.create" || kind === "entry.restore"
        ? "currencyChanged"
        : "currencyLocked";
    case "spot_taken":
      return "spotTaken";
    case "not_found":
      return "noAccess";
    default:
      return "failed";
  }
}
