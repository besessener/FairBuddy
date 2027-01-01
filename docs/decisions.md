# Decisions

This page is binding. Whoever changes a decision changes this page in the same pull request and says why. "Before" names what an earlier version of this page said.

## Hosting

- The frontend is a static Next.js export on GitHub Pages at `https://nobuddy.org/FairBuddy`, like the other nobuddy projects.
- The base path comes from the address of the site at build time (`PAGES_BASE_URL`), so another address needs no code change.
- The API runs on API Gateway's own URL, so it is a separate origin from the site. It allows CORS from the origin of `fairbuddy:siteUrl`, plus `http://localhost:3000` on stacks without protection.
- A stack can host the site itself on CloudFront (`fairbuddy:hostSite`, off by default). Reason: forks should not depend on GitHub Pages, and an origin of its own is the only real cure for the shared one.
    - The distribution depends on nothing from the API. The API and the image bucket take their CORS origins from it. So one deployment is enough, and the content security policy with the API's address stays in the HTML.
    - A domain (`fairbuddy:domain`) brings its certificate along, and at Cloudflare its DNS entries, too. Reason: they go with the stack. An entry that is left behind leads to nothing, until somebody else takes that address. For DNS elsewhere the deployment names the entry and waits.
    - The key for Cloudflare is the one secret that GitHub stores for this. Reason: whoever has several apps under one domain sets each of them up the same way, and Cloudflare offers no sign-in like that of AWS. Of our workflows only the step that deploys gets it. But it is a secret of the repository, so [whoever may push there can read it](security.md#what-we-accept). The price: it can change every entry of the zone, because Cloudflare has no right for a single one. Without it everything else still deploys, since Pulumi asks Cloudflare only about entries that change.
    - The address of CloudFront goes on working beside it and does not lead to the domain. Reason: who uses FairBuddy without an account has everything stored under the old address, and could no longer save it.
    - The security headers come from a policy of AWS and a small function. Before: a policy of our own. Reason: the free plan of CloudFront does not allow one. The price: HSTS for one year instead of two, and not for names below the address, where nothing is.
    - The site can be on the free plan of CloudFront (`fairbuddy:freePlan`, off by default). Reason: without it nothing limits what a flood of downloads costs, with it that is nothing. Off by default, because an account has only three such plans, and none while it uses the AWS Free Tier.
    - The firewall has one rule: 10,000 requests in 5 minutes for each address. Reason: a first visit is up to 125 requests, and a school or a party may share one address.
    - The module is called `hosting.py`, because Python has a module `site` of its own that is always loaded first.

## Data model

- One DynamoDB table with generic keys `pk`/`sk` and one index `gsi1` (`gsi1pk`/`gsi1sk`).

    | Item                          | `pk`                           | `sk`                           | `gsi1pk`                                | `gsi1sk`                                            |
    | ----------------------------- | ------------------------------ | ------------------------------ | --------------------------------------- | --------------------------------------------------- |
    | Group header                  | `GROUP#<id>`                   | `META`                         | `DUE` once deleted                      | `<purge date>#GROUP#<id>`                           |
    | Entry                         | `GROUP#<id>`                   | `EXP#<ulid>`                   | `GROUP#<id>`; `DUE` once deleted        | `EXP#<date>#<ulid>`; `<purge date>#EXP#<id>#<ulid>` |
    | Rule                          | `GROUP#<id>`                   | `RULE#<ulid>`                  |                                         |                                                     |
    | Activity                      | `GROUP#<id>`                   | `ACT#<ulid>`                   | `ENTRY#<id>#<entry>` if it is about one | `ACT#<ulid>`                                        |
    | Profile                       | `USER#<sub>`                   | `PROFILE`                      | `DUE` once deleted                      | `<purge date>#USER#<sub>`                           |
    | Payment details               | `USER#<sub>`                   | `PAYMENT`                      |                                         |                                                     |
    | Link to a group               | `USER#<sub>`                   | `GROUP#<id>`                   |                                         |                                                     |
    | Invitation                    | `INVITE#<code>`                | `META`                         |                                         |                                                     |
    | Device for push messages      | `PUSH#<sub>`                   | `DEVICE#<hash of the address>` |                                         |                                                     |
    | When all devices were removed | `PUSH#<sub>`                   | `SINCE`                        |                                         |                                                     |
    | Request for access            | `ACCESS#<code>`                | `META`                         |                                         |                                                     |
    | Address that has asked        | `ACCESS#<hash of the address>` | `ASKED`                        |                                         |                                                     |
    | Emails to the owner that day  | `ACCESS#<day>`                 | `MAILS`                        |                                         |                                                     |
    | The owner knows it gets full  | `ACCESS#WARNED`                | `META`                         |                                         |                                                     |

- **Members and balances live in the group header.** Before: one item `MEMBER#<user>` per membership. Reasons: members do not need an account, so there is no user to put into a key; every request needs all names and balances, and gets them with one read; one condition on the header protects all of them.

- **`gsi1` finds entries by date, the history of an entry, and what has to be purged.** Before: the groups of a user; the link item does that now, and consistently, which an index cannot.

- **Ids are ULIDs made by the client.** Before: made by the server. Reason: a request whose answer got lost can be sent again and changes nothing twice, also hours later from the offline queue. No `Idempotency-Key` is needed.

- Money is an integer amount in minor units plus an ISO 4217 currency code. No floats.

- Splits are stored per entry and always add up to the total. Leftover cents go to the largest remainder, deterministically; among equal ones the id of the entry decides, so it is not always the same person.

- **Each group has one main currency, and an entry in another one keeps the rate of its day.** Before: balances per currency, no conversion. Reason: people want to know one amount per person. Frozen rates keep old balances from moving.

- Balances are stored and change in the same transaction as the entry. Every read checks that they add up to 0, and they can be [worked out again](runbook.md#work-out-the-balances-of-a-group-again).

- **Payments count from the moment they are recorded.** The confirmation of the receiver changes no balance. Reason: otherwise both sides see different balances, and people pay twice.

- Deleted entries and groups can be restored for 30 days, then the sweep purges them.

- Recurring entries are created when somebody reads the group, not by a schedule. Reason: nothing to pay for and nothing to repair while nobody looks. After another rhythm or first day they go on from today. Before: from the day after the last one. Reason: nobody is told about recurring expenses, so new ones in the past would change balances unnoticed.

- **An activity keeps what it did to each balance** (`effect`), and who was put into the group by somebody else (`added`). Reason: the [push messages](#push-messages) are written up to half a minute later, when the entry can already say something else. The activity list does not show either.

- **Devices for push messages have a partition of their own, and DynamoDB removes them by itself** (TTL on `until`). Before: only the sweep removed anything. Reasons: the start page reads all of `USER#<sub>`, and the address of a phone that nobody uses any more must not stay.

- **What belongs to [requests for access](#who-gets-an-account) goes away by itself, too**, with the same `until`: a request after 30 days, the count of a day after two, the note for the owner after a week. DynamoDB can be days late, so the code looks at `until` itself where that matters.

- **Requests and stored records only gain optional fields.** Something is removed only one release after the site has stopped sending it. Reason: an installed site can stay open for days and sends later what was entered offline, so after a deployment an old site meets the new API, and after [going back](runbook.md#go-back-to-an-earlier-version) old code reads new records. An activity of a type that the site does not know reads "changed something". Any other new value that needs a text, such as a category, gets it one release before somebody can choose it.

- Point-in-time recovery is always on. Deletion protection follows `fairbuddy:protect`.

- **The table takes at most 300 write and 400 read units per second, and its index the same.** Before: no limit, then 1,000 and 3,000. Reason: one account that writes the largest entries at the limit of the API could cost about 2,000 dollars a day; now writing and reading cost [about 50](costs.md#the-worst-day) at most. People stay far below: in the first week the live site took at most 62 units in five minutes. Not lower, because restoring a backup writes up to 1,000 units with one request. There is no limit per account: counting would cost a write for each request.

## API

- API Gateway HTTP API with a Cognito JWT authorizer on `GET`, `POST`, `PUT`, `PATCH` and `DELETE /{proxy+}`. It asks for the scope `aws.cognito.signin.user.admin`, which only access tokens have.
- **API Gateway answers preflights itself.** Before: a route `OPTIONS /{proxy+}` to the Lambda. Reason: without an `ANY` or `OPTIONS` route it does so for nothing, and faster.
- Everything without sign-in is below `/public/`, route by route and each with a limit of its own: the preview of an invitation, and [asking for an account](#who-gets-an-account). Before: only the preview. Reason: whoever asks has no account yet, and the owner should not have to sign in to let somebody in.
- One Lambda (Python 3.14, arm64, 10 s) in `services/api` answers all requests, routed with Powertools. Domain logic (money, splits, balances) stays free of AWS code; data access goes through one module, `store.py`.
- **1024 MB** for it. Before: 512 MB. Reason: more memory is more CPU, which shortens cold starts, and at our size the price is a few cents.
- **20 requests per second, bursts of 100.** Before: 10 and 20, then 50 and 100. Reason: a visit takes about ten requests, and the burst is there for many people at once; the rate only decides what a flood costs.
- The roles of all Lambdas list each action and resource, without a managed policy.
- Logs are kept 14 days.
- **API Gateway writes one line per request: account, route, status, duration and size.** Before: only errors were logged, and without the account. Reason: nobody could find out which account causes load or cost, and so nobody could stop it. The path is left out because it can hold the code of an invitation, the address because nobody needs it.
- One rule calls it every five minutes. It purges, and as a side effect the first visitor rarely meets a cold start. Only one instance is kept warm, so at the start the site asks for the open group first and for the start page after it.
- Everybody without a spot in a group gets 404, never 403.

## Identity

- Cognito user pool with email sign-in and self sign-up, which a stack [can limit](#who-gets-an-account). The Cognito `sub` is the user id. With `fairbuddy:protect` the pool has deletion protection, because a new pool means new ids.
- **Our own form talks to Cognito directly, with email and password.** Before: authorization code flow with PKCE and the hosted page. Reasons: the hosted page looks foreign, and leaving the site can lose an invitation on the way. There is no other provider that would need redirects. It also needs a domain name that is unique in the whole region, which gets in the way of several stacks. The password goes over HTTPS to Cognito only and is never stored.
- **Essentials tier.** It has the rotation of refresh tokens and the same free amount as Lite.
- **Passkeys, and no MFA.** Before: only a password. A passkey needs the device and, every time, a face, a finger or the device code (`user_verification` is `required`), so it is two factors in one step, and a fake site cannot ask for it. A code after the password would cost more taps every time and an email or an app.
    - The password stays. Cognito adds a passkey only to somebody who is signed in, and with the password and a code by email people get back in when all their devices are gone. So a passkey makes signing in faster and safer for whoever uses it, but it does not close the way with the password: that alone still opens the account.
    - MFA for passwords can come later without giving up passkeys: Cognito then needs `MULTI_FACTOR_WITH_USER_VERIFICATION` as the `FactorConfiguration` of WebAuthn, and another way than the same mailbox for the second factor, such as an app for codes.
    - Nobody has to have one. The site offers it once after a sign-in with a password and "Stay signed in", and in Settings. Without that option the device may belong to somebody else, who could then open the account.
    - **Nobody types an address to sign in with a passkey.** Cognito wants to know whose passkey it is before it asks for one. The browser remembers the address after the first time, so signing in is one tap; with "Stay signed in" off only if the passkey is on this device. A browser that knows nothing yet asks twice: first for any passkey of the site, which names the account by its id (`sub`), then for that one with the challenge of Cognito. The first answer opens nothing, so nobody checks it. AWS does not document that the passkey holds the `sub` and that it works as `USERNAME`; tried on a real user pool in December 2026. Should that change, typing the address still works. Before: the address had to be typed once in each browser.
    - **A passkey belongs to one domain for good** (`fairbuddy:passkeyDomain`, else the host of `fairbuddy:siteUrl`). On any other address the site offers none, but Settings still lists and removes those of the account, because they open it elsewhere. After a change of the domain everybody has to add theirs again, so the domain is a setting of its own.
    - Through the API a stranger can tell an account without a passkey from an unknown address, which gets a made-up one. We accept that, because sign-up says anyway that an address is taken.
    - Passkeys stay when the password changes. Whoever had a stolen session could have added one, so the site then says how many there are. Only when the address was never confirmed before does it [remove them all](security.md#passkeys): they cannot belong to its owner. Sessions stay, too, when their passkey is removed; the site ends them after a new password and otherwise offers it.
    - Settings asks for the password again before a new passkey, when the last sign-in is more than ten minutes old. A borrowed phone must not become a way in for good.
    - It always asks for the password before the email address changes, because whoever has the address can reset the password, and before the account is deleted, because that cannot be undone.
- **Email addresses are not case-sensitive.** This cannot be changed on an existing pool, so the first deployment replaces the pool of `dev` once.
- **Passwords have at least 12 characters and no other rules.** Length helps; rules lead to `Passwort1!`.
- **Tokens stay in memory, unless a person chooses "Stay signed in".** Before: always in memory. Reason: an installed app that asks for the password after every reload is not usable. All Pages sites of the org share the `nobuddy.org` origin and can read its storage, so this is off at first, the refresh token rotates and can be revoked, and [Security](security.md#the-shared-origin) names the remaining risk.
- **When a stack hosts the site itself, "Stay signed in" is on at first.** Before: off everywhere. Reason: nobody else shares that origin, and being signed out after each reload surprises people. The last choice of a person counts more than either default.

## Who gets an account

- **A stack can limit its accounts** (`fairbuddy:maxAccounts`, not set by default). Then somebody needs an invitation to a group, or asks, and the owner of the site lets them in with a tap. Before: everybody could sign up. Reason: a hobby project has one person who pays and answers, and strangers should not decide how much. Forks stay open unless they choose otherwise, and existing accounts notice nothing.
- **Cognito asks a Lambda of ours before each sign-up**, the gate. Reason: the browser signs up at Cognito and not at the API, so a check in the site or in the API would stop nobody who calls Cognito directly.
    - Not only accounts that the API creates (`AdminCreateUserConfig` can turn sign-up off): then everybody with an invitation would have to wait for an email with a start password, too, and the API would have to handle passwords or codes.
    - It is a Lambda of its own, because Cognito waits only 5 seconds and the API needs longer to start. It comes in the same package, so there is one check for an invitation, not two.
    - Whatever goes wrong in it keeps people out. An open door that nobody notices would be worse than a closed one, which sets off an alarm.
- **The limit is soft.** The gate reads Cognito's own estimate of the number of accounts, so a few more can get in at the same moment. Reason: an exact number needs a counter of ours that every sign-up, every deletion and every account removed by hand would have to move, and that would be wrong for good after one mistake. Nobody is hurt by account 101.
- **Every account counts, invited or not**, and when all places are taken an invitation does not help either. Reason: one number that means what it says.
- **No SES.** Cognito's own sender stays, with [50 emails a day](deployment.md#more-than-50-new-accounts-a-day) for codes and start passwords, and SNS writes to the owner, because it already sends the alarms. Reasons: SES needs a verified domain with DNS entries, and AWS has to be asked before it writes to strangers. For 100 people 50 a day are enough, and since the gate refuses before Cognito sends anything, strangers can no longer use them up with invented addresses. Whoever knows the address of an account still can, with "Forgot password"; we [accept that](security.md#what-we-accept). Who needs more can still turn it on.
    - Asking sends at most 20 emails a day to the owner. After that it is closed until the next day, so that nobody can flood the mailbox. The answer is 429 and not 503, because 503 would set off an alarm although nothing is broken.
    - The email names the address and not the name. Before: both. Reason: a mail program makes a link of a name like `evil.example`, right beside ours.
- **The link in the email to the owner is all it takes to let somebody in.** No sign-in, because then a stack would need to know which account is its owner. The page behind it shows who asks and changes nothing until the button is pressed: mail programs open links by themselves.
- **Cognito makes the start password and sends it** (`AdminCreateUser`). Reason: so the password never passes through our code, and the email also proves that the address is right. The first sign-in replaces it.
    - **Allow** first asks for a new start password and creates an account only if there is none. So somebody who has a place and lost the email gets a new one without taking up another place, and the owner can repeat an **Allow** that broke off.
- **Asking has the same answer for every address**, so nobody learns who has an account.

## Pictures

- Private S3 bucket, uploaded with a signed form, read through signed addresses. The Lambda never moves the bytes to or from the browser.
- JPEG only, made on the device: smaller, and without the position of the photo.
- An upload that is never attached expires after a day, and its old version after one more. Before: the old version stayed for 30 days like that of a real picture. Reason: anybody with an account can upload a lot, and nobody needs it back.
- **People can show a photo of themselves, and only of themselves.** Emoji and initials stay the default. People without an account keep their initials: nobody should find a picture of themselves that somebody else has uploaded.
- **Groups name the id of a face, not its address.** The photo of a group has a signed address in every answer. 20 groups of 6 would need 120 of them, 25 to 75 ms of computing where we measured it, and most of these pictures are on the device already. So `GET /faces` signs only those that somebody asks for. The id is random and nobody can do anything with it alone.
- **The photo of a group stays on the device by its id, too.** Before: the browser loaded it from the signed address. Reason: that is another one in every answer, so each start loaded all photos again, and without a connection the emoji was there instead. The address is now only for the first download. The photo of a receipt that somebody else has added stays only in the memory of the tab: whoever looks at it again there does not load it again, and nothing is left on the disk.
- The folder of a person is `face-` and a hash of the account id, because the address of a photo shows it to others.
- **The profile is written before the groups that show it.** Afterwards every group is brought in line, deleted ones too because they can come back, and each of these writes makes sure that the profile is still the same. Whoever gets into a group at that moment does the same check. So no group keeps a photo that is gone. If the request breaks off, repeating it, saving the profile or opening the start page finishes the work. Only a new name goes to the groups first, because the old one tells in which of them I use another name.
- **There is one file per person.** Every change of the photo deletes all others in the folder, also what an earlier attempt has left.
- **Moving a trial gives its photo only to an account that has no profile yet.** Whoever had an account before has chosen how it looks, and on a shared device the trial can be somebody else's.
- **The old version of a face stays for one day**, not 30 like that of a receipt. Reason: whoever removes a picture of their face wants it gone, and it is easily taken again.

## Push messages

- **People are told when somebody else has changed their balance or has put them into a group, and of nothing else.** Before: no messages at all, because activity with marks seemed enough. Reason: without a message nobody knows that there is something to look at. More than this would soon be turned off. So these are silent: what I do myself, what I have undone at once, recurring expenses, confirmations, people who join, new titles and photos, and every group that I have muted or archived.
- **A stream of the table calls a second Lambda.** Before: one Lambda for everything. Reasons: inside the request every expense would wait for the services of Apple, Google and others, and after it a message could get lost. The activity is already in the transaction, so nothing changes for the API.
    - The stream holds only keys, never names or bank details. This cannot be changed on an existing stream.
    - It waits up to 20 seconds. So several changes make one message, and what was undone makes none.
    - Its role cannot read [bank details](security.md#push-messages), because it is the part that talks to other companies.
- **A message is a hint, so each one is tried once.** One that gets lost is better than one that comes twice, and the activity has everything. Only while it reads the table may the Lambda fail and start again; once it sends, it never does. It also does not wait for a push service that does not answer: two seconds before its time is up it ends, and what is left counts as dropped. Nobody gets more than three messages for one batch.
- **The server writes the whole message**, in the language of the device. Reason: Safari and Firefox show this format ([declarative web push](https://webkit.org/blog/16535/meet-declarative-web-push/)) without our code, and on iPhones taps are reported to get lost when a service worker has to answer them. For the others our service worker shows the same. One thing differs: Android puts the logo in front by itself, so there our picture is an empty one. Without any, Chrome adds a letter in a grey circle.
- **Titles, names and amounts are in it.** Without them it would say nothing. Phones can hide them on the lock screen, so there is no setting for that. Notes, photos, bank details and whole balances are never in it, and neither is the name of a group that somebody has put me into.
- **One switch per device, and none for kinds of messages.** It needs "Stay signed in": a borrowed device would otherwise go on showing amounts. We ask only after a tap, in Settings and once on the page Activity.
- **A device belongs to a sign-in.** It ends 90 days after it, like the session. Turning it off and signing out tell only the browser, which also works offline; the push service then refuses the next message, and the server deletes the address. Signing out waits for no call to the server; if the browser is closed in that moment, the next start of the app ends what is left. Signing out everywhere, a new password and deleting the account remove all devices on the server, and it takes none from sessions that began before.
- **`cryptography` does the encryption, about 100 lines of our own the rest.** Reason: `pywebpush` is twice as large and brings two HTTP clients.
- **Each stack has a key pair of its own**, made by Pulumi. The private key is in the settings of the second Lambda, not in SSM or Secrets Manager. Reason: that would be one more part and one more right, and with the key alone nobody can send anything: the address and the keys of a device are needed, too. A [new pair](runbook.md#change-the-key-of-the-push-messages) works without a new release.

## Browser

- The page always shows the confirmed state plus the queue of unsent changes. Trial mode uses the same code without a server.
- **A change is written to `localStorage` before it is shown**, and removed once IndexedDB has it. Reason: IndexedDB answers after some milliseconds, and a page that is reloaded or closed in between loses what it has not finished. `beforeunload` can only ask, and does not exist on iPhones. A power cut within the first moment can still lose a change, because the browser decides when `localStorage` reaches the disk. Pictures are too large for it, so they are in IndexedDB before a change names them.
- Offline: a service worker of our own keeps the app pages and all that opens from them, plus every other file once the device has used it, and IndexedDB the data. Before: the whole site. Reason: the whole site is about 1 MB, the budget 550 kB, and much of it needs a connection anyway. The build stops when a file that is left out cannot be told apart any more. Only adding works offline, because it cannot conflict.
- **A new entry names the main currency it was made for** (`baseCurrency`, optional). Reason: a group without entries may change its currency, and an expense that waited offline would then be stored as so many of the new one. The server refuses it, and the person sees why.
- **A new store in IndexedDB needs a higher version** (`lib/data/database.ts`), which adds it to what a device already has. `released.test.ts` opens a database of the first release, because a trial exists nowhere else. A tab with older code lets go of the database and loads itself again; it must not take this for signing out.
- **The content security policy is written into each page, with a hash per inline script.** GitHub Pages cannot send headers.
- **The invitation code is in the fragment of the link** (`/join/#<code>`), so it reaches no server log.
- The rules of money exist in Python and TypeScript. Common examples in `tests/vectors/` keep them equal.
- `lean-qr` is the only package at runtime besides Next.js and React. Writing QR codes ourselves is not worth it; forms, dates, icons and queries are.
- Exchange rates come from `https://api.frankfurter.dev`, asked by the browser. It needs no key, and the API waits for nobody else.

## Look

- **The amount is the interface.** White or nearly black ground, one typeface, lines instead of cards. No pills, no circles, no shadows, no gradients. Before: warm paper colours, cards, chips and outlined buttons. Reason: the owner found it dated and too round.
- **The accent colour stands in one place per screen: the slab**, an area that reaches the edge and says the next step in words, such as "Settle up with Mia". The colour is always an area with black on it, never text, a line or an icon. Without a slab, the square plus of the tab bar has it.
- What can be tapped shows it in one of five ways: the slab, an underlined word, a value with a small arrow, an icon of its own, or a row with an arrow or an amount. Grey text without one of these signs does nothing.
- Owing money is black, not red. Green is for money that comes to me and always has words beside it, and marks the way into the archive. Red is for errors and for what deletes.
- **What can be done with a group is in its settings, and nowhere else**: pin, mute, archive, export, leave, delete. The menu of a phone holds only what is a tab on a desktop. Before: archive, pin and export were in both, leaving and deleting only in the settings. The list of groups has a shortcut to two of them, archive and delete or leave: on a phone a row is swiped, on a desktop it has two buttons, which wait until the mouse or the focus is there. It asks before it deletes, and archiving can be undone. The CSV of the rows on screen stays at the ledger of a desktop.
- **A swiped entry goes without a question, a swiped group does not**: one entry is back with "Undo", as from its menu, and only a series asks what else goes. To the right it opens the editor, in black: green would say that something is done already.
- Nothing that touches an edge is rounded; what floats has corners of 4 pixels.
- **The same thing looks the same everywhere.** Titles have 22 or 28 pixels, a slab touches both edges of a phone, the arrow of a row has 20 pixels and that of a value 16, Back is on the left and Close on the right, a form of a few fields is a sheet as high as its content. A test compares all but the sheets on every screen, because a review found 54 places that had drifted apart.
- **One typeface, Special Gothic**, 32 kB for all weights, plus 1.3 kB of Archivo for the letters of the wordmark. Before: Archivo, Inter and Plex Mono. Reason: calmer, and a third of the bytes.
- Six accents to choose from, marigold first, because the logo has it. Coral is gone; whoever had it gets marigold.
- The money bag and the wordmark belong to the brand and stay as they are.
- **On a phone no line with the brand stands above the pages of the app.** The amount or the title comes first, and the brand stands at the end of the settings. Before: 57 pixels on every page, always in sight, for a link that the tab bar has too.
- **The start page adds what I owe and what I get back separately** and never takes one from the other. Before: only the difference. Reason: the two are settled with different people.

## Resilience

- pyresilience is not used (ticket 62). All calls of the Lambda go through botocore, which already retries with backoff and a limit; a second layer would multiply the attempts. Circuit breakers and rate limiters keep their state in one process, which Lambda throws away, or in Redis, which would be one more service to run and pay for. The second Lambda does call other services, the push services, and we looked again: it [tries each message once](#push-messages), so there is nothing to repeat or to break off.
- Instead: short timeouts that fit into the 10 seconds, ids from the client with conditional writes, versions against lost updates, repeated transactions with a random delay, and in the browser timeouts, backoff and a queue that survives a reload.

## Not now

- Notifications by email. They need a verified sender, a way to unsubscribe and settings per person. Push messages do the job.
- Infracost: it does not read Pulumi. The [cost page](costs.md) and an AWS budget replace it.
- Everything else is in [Features](features.md#what-it-does-not-do-and-why).

## Quality

- Browser tests and Lighthouse run on the built site under its base path, together with the real API code on emulated AWS, not on the development server. Reason: service worker, policy and base path exist only there. The live site has no base path, but a forgotten one shows only with it; a few tests run again without.
- The build fails when a page exceeds its [size budget](testing.md#lighthouse-and-budgets).
- **App pages may load 195 kB of JavaScript, a group 200 kB, and show their largest content after 3.8 seconds in Lighthouse.** Planned were 180, 190 and 2.5. Reason: measured. Next.js and React are 142 kB, and the page for joining, which has hardly more, needs 2.4 seconds to draw its content in the browser. The data layer (offline queue, several tabs, undo) is 25 kB, the frame 17. The parts for signing in and for the API load only when an account is used, and `next/link` is not used.
- **Chromium compiles all scripts while they load, beside the main thread.** Before: each function when it was first called. Reason: that was most of what blocked a phone at the start (a group in Lighthouse: 250 ms, now 15), and React and Next.js, whose code we cannot make smaller, caused most of it. The build puts the comment `//# allFunctionsCalledOnLoad` on top of each file. Other browsers ignore it. It costs 1.5 MB of memory for functions that are never called. Also with all of the work on a single core the content comes half a second earlier.
- **Fewer, larger files.** A group loads 13 scripts instead of 20, any other part up to 18 kB. Before: at most 10 kB, the editor 15. Reason: each file costs a request, and the content of a group comes 140 ms earlier in Lighthouse, the editor 380 ms. App pages got 2 to 3 kB smaller, because larger files compress better. The desktop part is now measured as a whole, 43 of 45 kB; before, only its largest file was, although all five together had 46.
- **The React Compiler works only where a component says `"use memo"`**: the lists of entries. Reason: compiled code is a fifth larger, which every page would pay, and only long lists gain from it.
- **Mutation tests have to notice 80 % of the changes, in each part.** They run in parts, each in a job of its own ([Testing](testing.md)). Before: two for Python, one for the frontend. Reason: they did not finish in time.
- Two things are left out of them. In the frontend the text catalogues (`messages.ts`): they are data and have a test of their own. In Python the `|` between types, such as `int | None`: Python never evaluates it there, so no test can notice a change.
- **`pyproject.toml` holds the layers of the API**, and import-linter checks them: the domain imports nothing of AWS, only the modules named there talk to it, and what sends push messages knows neither pictures nor anything that writes to a group. Before: only this page said so. ESLint does the same for the folders of the site.
- **A tool comes in only if it finds something that the others cannot.** Tried and left out: dependency-cruiser (Knip finds circular imports, unused files and wrong packages, ESLint checks the layers), eslint-plugin-sonarjs (no mistake found, only matters of style), jscpd (three short repetitions in 53,000 lines), markdownlint (mdformat writes the Markdown, a test follows the links) and editorconfig-checker (Prettier, ruff and the hooks for line ends already cover it).
- Of the security tools of the other repositories, Trivy, OpenSSF Scorecard and attestations stay out: Trivy does not read Pulumi in Python, and osv-scanner already knows the holes in dependencies. What Scorecard finds in the files, zizmor and the repository tests find too. A release has no files whose origin could be proven.
- Workflows call `./buddy.sh`, never the tools directly, so that CI and developers run the same thing.

## Environments

- Separate AWS accounts for dev and prod, one Pulumi stack each, KMS secrets provider.
- Until those accounts exist, everything runs as the `dev` stack in the current account.
- All names start with `fairbuddy-<stack>`, so stacks can also share an account and a state bucket. A stack name has at most 30 lower-case letters, digits and hyphens, because it becomes part of bucket names; the program refuses others.
- Stack config: `fairbuddy:protect` (prod: `true`) turns on deletion protection and drops the localhost origin.
- The scripts act on `$STACK` (default `dev`). The region is `eu-central-1`, pinned in the project config; a stack can override it.
- The state bucket is `fairbuddy-pulumi-state`; `PULUMI_BACKEND_URL` names another one.
- **Everything that is merged goes live**, once CI on `main` is green: the workflow `Go live` deploys the stack that the repository variable `DEPLOY_STACK` names. Without `DEPLOY_ROLE` nothing happens. Before: only by hand. Reason: what is merged and what people use should not drift apart.
    - AWS trusts GitHub by OpenID Connect, only for `main` of this one repository. Reason: a stored key works for whoever finds it, and until somebody deletes it.
    - The role may change most settings of what holds data, but neither read nor delete it. Reason: otherwise every change of the table or of the sign-in would go live by hand, past CI. It gives roles only what the policy `boundary` allows. This does not make a merge harmless, because the app itself works with the data. It keeps a mistake from deleting everything.
    - The site is built in a job without any right, because hundreds of packages run there. The jobs with the right to deploy install only Pulumi, the AWS CLI and the API, because some of our tools update themselves.
    - It cannot be started by hand, only repeated in a run of CI. Reason: that is the only place where everything was tested. The state of the stack remembers which commit was deployed last, so that repeating an old run does not bring back old code.
    - The passphrase is random and in the Parameter Store, where only this role and the administrator can read it. Before: chosen by a person and stored in GitHub. A key in KMS would do the same for a dollar a month.
- **On GitHub nothing else changes a stack.** Before: a workflow `Stack` to deploy, publish or destroy. Reason: somebody could start it on any branch, past CI, and it needed a stored AWS key. To create or remove a stack takes a login of one's own.
- The Pages build reads the repository variables `API_URL`, `AUTH_URL`, `USER_POOL_CLIENT_ID`, `IMAGES_URL`, `PASSKEY_DOMAIN` and `PUSH_KEY` (stack outputs, not secrets). `./buddy.sh pulumi publish-outputs` prints the commands, also after a stack was created anew. Before: `LOGIN_URL`, which went with the hosted page.

## Changes to `main`

- Only signed commits, only through pull requests, squash only, all checks green. A [ruleset](releasing.md#rules-for-main) on GitHub enforces it; an admin applies it.
- Small updates of tools merge themselves, nothing else does. Reason: the tests can judge a tool, but not whether new code in the app or with the right to deploy is honest. [What that covers](releasing.md#updates-from-dependabot).
- The local hook reads the signature header of a commit instead of Git's own verdict (`%G?`): Git calls SSH signatures missing as long as no list of signers is set up.
- Releases are tags with notes made from the commits. No changelog file and no release pull request, because `main` takes only pull requests, and those of GitHub's own token run no CI.

## Lambda packaging

- `./buddy.sh service package` builds `build/lambda/api` and `build/lambda/notify` with `uv export --no-editable` and `uv pip install --target`.
- **The two hold the same code, but only the second has `cryptography`** (the extra `push`). Before: one package. Reason: its 16 MB would only make the start of the API slower. import-linter makes sure that the API never needs it.
- It compiles all modules, with hashes that Python does not check. Reason: Lambda cannot store compiled files, and without them a cold start took about 800 ms for imports instead of 263 (measured on a development machine).
- `./buddy.sh pulumi deploy` packages first.
