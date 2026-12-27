# API

JSON over HTTPS, on one HTTP API in front of one Lambda. A second one [tells people about changes](#push-messages), and a third [may refuse a sign-up](#the-gate); no route leads to them. The exact shape of every body is in [`frontend/app/lib/client.ts`](../frontend/app/lib/client.ts); the operation names below are the methods of `ApiClient` there. `services/api/src/fairbuddy_api/schemas.py` checks the same shapes on the server.

## Basics

- Send `Authorization: Bearer <access token>` from Cognito. The ID token is refused.
- Bodies are camelCase JSON. Unknown fields are refused. Integers are strict: `12.0` and `"12"` fail.
- **Money** is an integer in the smallest unit of the currency: `1250` is 12.50 EUR, and 1250 JPY.
- **Ids** are ULIDs, 26 characters in upper case, made by the client. Creating the same id again returns the stored thing with 200 instead of 201, so every request can be repeated.
- **Changes** carry the `version` that you saw: in the body, for `DELETE` in the query. If it is no longer current you get 409 with the stored version in `current`.
- **Lists** are pages: `{"items": [...], "next": "..."}`. Pass `next` as `before`. Only `next: null` ends the list; a page may be shorter than `limit`.
- Answers have `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`. Dates are `YYYY-MM-DD`, times are UTC.

## Terms

| Term          | Meaning                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| Member, spot  | A place in a group. An account is optional; without one it is an open spot                                         |
| Entry         | An `expense`, a `refund` ("Money back") or a `payment`                                                             |
| Balance       | Paid minus own share, in the currency of the group. Positive: gets money back. All balances of a group add up to 0 |
| Rule          | A template with a schedule that creates expenses                                                                   |
| Main currency | The currency of the group. Every entry also has its amount in it, `baseAmount`                                     |

## Routes

"Member" means: has an account on a spot of a group that is not deleted. Everybody else gets 404, so nobody can find out which groups exist.

### Me

| Operation             | Route                     | Answer           | Notes                                                                                                                                                     |
| --------------------- | ------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getHome`             | `GET /home`               | `Home`           | `profile` is null at the first visit. Creates recurring entries that are due in groups I have opened, and finishes a change of my profile that broke off  |
| `putProfile`          | `PUT /me`                 | `Profile`        | Name, emoji and colour are copied to my spots. `imageId` is ignored: the photo has routes of its own                                                      |
| `deleteAccount`       | `DELETE /me`              | 204              | [Deleting an account](security.md#personal-data); can be repeated                                                                                         |
| `getMyPaymentDetails` | `GET /me/payment-details` | `PaymentDetails` |                                                                                                                                                           |
| `putMyPaymentDetails` | `PUT /me/payment-details` | `PaymentDetails` | Null removes a method. `changed` says that there was something else before: another value, or another method. It is false only for what was entered first |
| `savePush`            | `PUT /me/push`            | 204              | Tell this browser about changes: `{endpoint, p256dh, auth, language}` as the browser gives them. The same one again replaces what is stored               |
| `removePushes`        | `DELETE /me/push`         | 204              | Forget all browsers of the account, and refuse new ones from sessions that began before                                                                   |

### Groups

| Operation         | Route                            | Answer             | Notes                                                                                                                                   |
| ----------------- | -------------------------------- | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `createGroup`     | `POST /groups`                   | 201 `Group`        | Needs a profile. `known` adds the account behind a spot of a group we share                                                             |
| `getGroup`        | `GET /groups/{g}?entries=1..200` | `GroupView`        | With suggested payments and the first page of entries                                                                                   |
| `getGroup`        | `GET /groups/{g}?known=&since=`  | 204 or `GroupView` | 204: nothing changed since revision `known`. Else what changed since the activity `since`; `changes: null` means load the entries again |
| `updateGroup`     | `PATCH /groups/{g}`              | `Group`            | The currency only while there is no entry and no rule                                                                                   |
| `deleteGroup`     | `DELETE /groups/{g}?version=`    | 204                | Owner; purged after 30 days                                                                                                             |
| `restoreGroup`    | `POST /groups/{g}/restore`       | `Group`            | Owner, within 30 days                                                                                                                   |
| `updateGroupLink` | `PATCH /groups/{g}/me`           | 204                | For me alone: seen, pinned, archived, muted                                                                                             |

### Pictures

| Operation            | Route                                  | Answer                  | Notes                                                                                                         |
| -------------------- | -------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `uploadImage`        | `POST /groups/{g}/images`              | 201 `{imageId, upload}` | Then post all `upload.fields` and the `file`, last, to `upload.url` within 5 minutes                          |
| `getImageUrl`        | `GET /groups/{g}/images/{imageId}`     | `{url, expiresAt}`      | Signed for 1 hour                                                                                             |
| `setGroupImage`      | `PUT /groups/{g}/image`                | `Group`                 | `{imageId}`                                                                                                   |
| `deleteGroupImage`   | `DELETE /groups/{g}/image`             | `Group`                 |                                                                                                               |
| `setEntryImage`      | `PUT /groups/{g}/entries/{e}/image`    | `EntryResult`           | `{imageId}`. Never conflicts with an edit                                                                     |
| `deleteEntryImage`   | `DELETE /groups/{g}/entries/{e}/image` | `EntryResult`           |                                                                                                               |
| `uploadProfileImage` | `POST /me/images`                      | 201 `{imageId, upload}` | Like `uploadImage`, but at most 64 kB                                                                         |
| `setProfileImage`    | `PUT /me/image`                        | `Profile`               | `{imageId}`. Needs a profile. Copied to my spots, like emoji and colour, also in deleted groups               |
| `deleteProfileImage` | `DELETE /me/image`                     | `Profile`               | Emoji and colour show again. Can be repeated: it deletes every file there is of my photo                      |
| `getFaces`           | `GET /faces?ids=`                      | `Faces`                 | 1 to 100 image ids with commas in between. Signed for 1 hour; ids of people in none of my groups are left out |

Only JPEG, at most 1 MiB, with at most 512 pixels on each side for a group and 1600 for a receipt; a larger one is `invalid`. An upload that is never attached disappears after a day or two. One picture belongs to one entry or group; attached to a second one, the answer is `image_missing`.

A photo of a person is a JPEG of at most 64 kB and 256 pixels on each side; a larger one is `invalid`. Everybody sets only their own, so an open spot never has one. Groups and `Home` name just the `imageId` of each member. The picture behind an id never changes, so the site keeps it and asks `getFaces` only for those it does not have.

### Members

| Operation                 | Route                                         | Answer                    | Notes                                                                                                                              |
| ------------------------- | --------------------------------------------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `addMember`               | `POST /groups/{g}/members`                    | 201 `Group`               |                                                                                                                                    |
| `renameMember`            | `PATCH /groups/{g}/members/{m}`               | `Group`                   | Myself or an open spot                                                                                                             |
| `removeMember`            | `DELETE /groups/{g}/members/{m}`              | `Group`; 204 if it was me | Myself, any open spot, or as the owner anybody. If the owner removes somebody with an account, the invitation ends too             |
| `claimMember`             | `POST /groups/{g}/members/{m}/claim`          | `Group`                   | "That's me": I take an open spot and give up my unused one                                                                         |
| `getMemberPaymentDetails` | `GET /groups/{g}/members/{m}/payment-details` | `PaymentDetails`          | Only while I owe money in the group and the other gets some back (`not_owing`), and once they have opened the group (`not_opened`) |

What happens to a spot when its account leaves:

| The spot                   | Result                          |
| -------------------------- | ------------------------------- |
| is in no entry and no rule | It is deleted                   |
| is in some, balance 0      | It is archived                  |
| has a balance              | It stays open, with the balance |

If the owner leaves, the member who joined first takes over. If the last account leaves, the group is deleted.

### Invitations

| Operation       | Route                        | Answer          | Notes                                                                          |
| --------------- | ---------------------------- | --------------- | ------------------------------------------------------------------------------ |
| `getInvite`     | `POST /groups/{g}/invite`    | `Invite`        | The current code, or a new one. `{"reset": true}` ends the old one; owner only |
| `previewInvite` | `GET /public/invites/{code}` | `InvitePreview` | **Without sign-in**; at most 5 requests per second                             |
| `openInvite`    | `GET /invites/{code}`        | `InviteDetails` | With the open spots                                                            |
| `joinInvite`    | `POST /invites/{code}/join`  | `JoinResult`    | `{"claim": memberId}` or `{"new": {"id", "name"}}`                             |

A code has 128 random bits and is valid for 30 days. Links are `<site>/join/#<code>`; what follows `#` is never sent to a server.

### Access

How somebody new gets an account. All of these work **without sign-in**, at most 5 requests per second each. With [`fairbuddy:maxAccounts`](deployment.md#only-people-you-know) a stack limits the accounts. Then an account needs an invitation to a group, or the owner of the site, who gets an email for each request and lets people in with a tap. Without the setting everybody may sign up, and only the first route does something.

| Route                        | Answer            | Notes                                                                                                                                                                                                                                                         |
| ---------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /public/access`         | `{limit, isFull}` | `limit: null`: everybody may sign up. How many accounts there are is not in it                                                                                                                                                                                |
| `POST /public/access`        | 202 `{}`          | `{email, name}`. The same answer for every address, whether it has an account, has asked before or is new. Only the first request sends an email                                                                                                              |
| `GET /public/access/{code}`  | `{email, name}`   | For the owner. Changes nothing, because mail scanners open every link                                                                                                                                                                                         |
| `POST /public/access/{code}` | `{sent}`          | Creates the account; Cognito sends the start password. Who has an account and has never used theirs gets a new one, also when all accounts are taken. `sent: false`: they have a password of their own, so there is no email. A second time: `invite_invalid` |

The email names the address, but not the name: that is only on the page, so that a stranger cannot put the address of a page into the email. The address may have only letters, digits and `. _ % + ' -` before the `@`, and must not begin with `www.`. The link in the email is `<site>/allow/#<code>`, with a code like that of an invitation. A request ends after 30 days, or when it is allowed. Then the same address may ask again.

- `not_found`: everybody may sign up, so there is nothing to ask for.
- `limit_reached`, without `fields`: all accounts are taken. The request stays, so the owner can make room and tap again.
- `too_many`: 20 emails have gone to the owner today. The next day begins at midnight UTC.
- `busy`: Cognito cannot send the start password, for example because [all its emails](deployment.md#more-than-50-new-accounts-a-day) of the day are used up.

#### The gate

The site signs up at Cognito and not here, so with a limit Cognito asks a Lambda first (`gate.py`). It needs the code of a valid invitation as `ClientMetadata: {"invite": "<code>"}` of `SignUp`. Otherwise Cognito answers `UserLambdaValidationException`, and its `message` has one of these words:

| Word            | Meaning                                                                     |
| --------------- | --------------------------------------------------------------------------- |
| `ACCESS_INVITE` | No invitation, or one that is unknown, expired, reset or of a deleted group |
| `ACCESS_FULL`   | The invitation is fine, but all accounts are taken                          |
| `ACCESS_FAILED` | Something else went wrong. Nobody gets in then                              |

Cognito only estimates how many accounts there are, so a few more than allowed can get in. When 80 % are taken, the owner gets an email, at most once a week and only when somebody wants to get in.

### Entries

| Operation       | Route                                                 | Answer            | Notes                                                             |
| --------------- | ----------------------------------------------------- | ----------------- | ----------------------------------------------------------------- |
| `listEntries`   | `GET /groups/{g}/entries?from&to&before&limit=1..200` | Page of `Entry`   | Newest date first; default 50                                     |
| `createEntry`   | `POST /groups/{g}/entries`                            | 201 `EntryResult` |                                                                   |
| `importEntries` | `POST /groups/{g}/entries/batch`                      | `ImportResult`    | `{"entries": [...]}`, 1 to 50, all or none; known ids are skipped |
| `getEntry`      | `GET /groups/{g}/entries/{e}`                         | `EntryDetail`     | With the newest 50 changes; also for deleted entries              |
| `updateEntry`   | `PUT /groups/{g}/entries/{e}`                         | `EntryResult`     |                                                                   |
| `deleteEntry`   | `DELETE /groups/{g}/entries/{e}?version=`             | `EntryResult`     | Purged after 30 days                                              |
| `restoreEntry`  | `POST /groups/{g}/entries/{e}/restore`                | `EntryResult`     |                                                                   |
| `confirmEntry`  | `POST /groups/{g}/entries/{e}/confirm`                | `EntryResult`     | The receiver of a payment. Changes no balance                     |

Every member may change every entry; the activity shows who did.

A new entry may name the `baseCurrency` that its `baseAmount` was worked out in. When the group has another main currency by now, for example because the phone was offline meanwhile, the answer is `currency_locked` and nothing is stored. Without it, the main currency of the group is assumed.

### Rules and activity

| Operation           | Route                                          | Answer              | Notes                                                                                                           |
| ------------------- | ---------------------------------------------- | ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `listRules`         | `GET /groups/{g}/rules`                        | `{"items": Rule[]}` |                                                                                                                 |
| `createRule`        | `POST /groups/{g}/rules`                       | 201 `RuleResult`    | Expenses in the main currency only. What is due is created at once, by me; later entries have `createdBy: null` |
| `updateRule`        | `PUT /groups/{g}/rules/{r}`                    | `RuleResult`        | Entries of the past never change, and another schedule adds none before today                                   |
| `deleteRule`        | `DELETE /groups/{g}/rules/{r}?version=`        | `Group`             |                                                                                                                 |
| `listGroupActivity` | `GET /groups/{g}/activity?before&limit=1..100` | Page of `Activity`  | Default 30                                                                                                      |
| `listActivity`      | `GET /activity?before&limit=1..100`            | Page of `Activity`  | All my groups                                                                                                   |

## Push messages

After somebody else has changed my balance, or has put me into a group, each of my browsers gets one message about it, at most about half a minute later. [Decisions](decisions.md#push-messages) lists what stays silent.

```json
{
  "web_push": 8030,
  "notification": {
    "title": "Lisbon",
    "body": "Mia added Dinner, €48.00\nFor you: −€16.00",
    "lang": "en",
    "tag": "01JGENTRY00000000000000001",
    "navigate": "https://nobuddy.org/FairBuddy/group/?g=01JGGR0VP00000000000000001&e=01JGENTRY00000000000000001",
    "icon": "https://nobuddy.org/FairBuddy/icon-192.png",
    "badge": "https://nobuddy.org/FairBuddy/badge.png"
  }
}
```

- The second line is what the change does to my balance, in the main currency of the group.
- Several changes in one group become one message, "Mia made 4 changes". Then `tag` is the id of the group, and `navigate` leads to its activity.
- When somebody has put me into a group, `tag` is always `added`, so there is only one such message at a time.
- `endpoint` has to be an `https` address of `fcm.googleapis.com`, `updates.push.services.mozilla.com`, `*.push.apple.com` or `*.notify.windows.com`; anything else is `invalid` with the field code `format`. `language` is `en` or `de`.
- A device is forgotten 90 days after the sign-in with which it was saved, when its push service says that it is gone, or when ten newer ones have been saved.
- There is no route to remove one browser or to list them. A browser ends its subscription by itself, and the next message then finds that out.

## An example

```http
POST /groups/01JGGR0VP00000000000000001/entries
Authorization: Bearer <access token>
Content-Type: application/json
```

```json
{
  "id": "01JGENTRY00000000000000001",
  "kind": "expense",
  "title": "Dinner",
  "category": "food",
  "note": "",
  "date": "2026-06-12",
  "amount": 1000,
  "currency": "EUR",
  "rate": null,
  "baseAmount": 1000,
  "payers": { "01JGMEMBER000000000000ADA0": 1000 },
  "split": {
    "mode": "equal",
    "members": [
      "01JGMEMBER000000000000ADA0",
      "01JGMEMBER000000000000BEN0",
      "01JGMEMBER000000000000CAR0"
    ]
  },
  "method": null
}
```

The answer has the entry with everybody's share, here 333, 334 and 333, and the new balances of the group.

## How amounts are worked out

- **Split**: `equal` names members, `shares` whole numbers, `percent` hundredths of a percent that add up to 10000, `exact` amounts that add up to `amount`, `items` a list of prices with the units per member. An itemised bill is spread over its items, so a tip or a discount is simply the difference to `amount`.
- **Rounding**: everybody gets the whole part of their share. Left-over cents go to the largest remainders; among equal ones the turn comes from the last two characters of the entry id. So the result is always the same, and nobody is always the one who pays more.
- **Other currency**: `rate` is a decimal string, main currency for one unit of the entry's currency, and `baseAmount` is the result rounded half up. With `rate: null` any `baseAmount` is accepted: it is what your bank charged.
- **A payment** from A to B is `payers: {A: X}` with `split: {"mode": "exact", "values": {B: X}}`, no category and a `method`.
- **Suggested payments** are at most one fewer than people with an open balance, and the smallest possible number for up to 12 of them.
- **A rule** counts from its start date: monthly from 31 January is 28 February, then 31 March.

The reference is `services/api/src/fairbuddy_api/domain/`; `tests/vectors/` has the examples that both languages must solve.

## Errors

```json
{
  "error": {
    "code": "invalid",
    "message": "The request is not valid.",
    "fields": [{ "path": "payers", "code": "payer_sum" }],
    "current": null
  }
}
```

`message` is for developers. `fields` names the place and the reason, never the value.

| Status | Codes                                                                                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 400    | `bad_json`                                                                                                                                                                                       |
| 401    | No valid access token; answered by API Gateway in its own format. `unauthorized` from `PUT /me/push`: the session is older than the last `DELETE /me/push`                                       |
| 403    | `owner_only`, `not_yours`, `not_owing`, `not_opened`                                                                                                                                             |
| 404    | `not_found`, `invite_invalid` (unknown, expired, reset and used codes look the same)                                                                                                             |
| 409    | `version_conflict` and `entry_deleted` (both with `current`), `id_taken`, `profile_required`, `spot_taken`, `spot_in_use`, `already_member`, `currency_locked`, `limit_reached`, `image_missing` |
| 410    | `account_deleted`                                                                                                                                                                                |
| 413    | `too_large`                                                                                                                                                                                      |
| 422    | `invalid`, with `fields`                                                                                                                                                                         |
| 429    | Too many requests; answered by API Gateway in its own format. `too_many`: 20 people have [asked for access](#access) today                                                                       |
| 500    | `internal`                                                                                                                                                                                       |
| 503    | `busy`; wait as long as `Retry-After` says and repeat                                                                                                                                            |

| Field code                                                                                                | Meaning                                   |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| `required`, `unknown_field`, `type`, `range`, `length`, `characters`, `format`                            | The value itself                          |
| `unknown_member`, `archived_member`, `known_person`                                                       | People                                    |
| `payer_sum`, `exact_sum`, `percent_sum`, `weight_sum`, `item_sum`, `conversion_mismatch`, `payment_shape` | The parts of an entry do not fit together |
| `iban_checksum`, `iban_length`, `iban_country`, `bic_required`                                            | Bank details                              |
| `groups`, `members`, `entries`, `rules`                                                                   | Which limit was reached                   |

## Limits

| What                                                                | Limit                                                   |
| ------------------------------------------------------------------- | ------------------------------------------------------- |
| Group name 60, names of people 40, title and item name 80, note 500 | Characters after trimming                               |
| Amount                                                              | 1 to 100000000000                                       |
| Active members 50; all spots 100                                    | Per group                                               |
| Entries 5000; rules 50                                              | Per group                                               |
| Groups                                                              | 100 per account                                         |
| Groups that others have put me into and I have not opened           | 10; then `limit_reached` at `known` for whoever adds me |
| Browsers with push messages                                         | 10 per account; the oldest goes                         |
| Items                                                               | 60 per entry, 1 to 99 units                             |
| Shares                                                              | 0 to 99                                                 |
| Date                                                                | 2000-01-01 to 366 days from today                       |
| Body                                                                | 128 KB; import 512 KB                                   |
| Picture of a receipt; of a group                                    | JPEG, 1 MiB, 1600 × 1600; 512 × 512 pixels              |
| Photo of a person                                                   | JPEG, 64 kB, 256 × 256 pixels                           |
| Accounts                                                            | `fairbuddy:maxAccounts`, else none                      |
| Requests for access                                                 | 20 emails to the owner per day, 1 per address           |
| Email address                                                       | 128 characters, like the names of users at Cognito      |
| Requests                                                            | 50 per second, bursts of 100, for the whole API         |

A backup or a trial group is restored with everybody in it, also those who have left. With more than 50 people that is refused, because they count as active until the end.

Limits, categories and colours that the site knows, too, are in `tests/vectors/limits.json`.

**Categories**: `food groceries transport lodging activities shopping home health gifts other`.
**Colours**: `marigold coral rose lilac sky mint lime sand`.
**Currencies**: all of ISO 4217 that are in daily use, with 0, 2 or 3 decimals; the list is `tests/vectors/currencies.json`.
**Payment details**: a PayPal.Me name of 1 to 20 letters and digits; an IBAN with a valid check digit, with a BIC for countries that need one; or one line of up to 60 characters without a web address.
