# Architecture

A static site, two Lambdas (three with [a limit for accounts](deployment.md#only-people-you-know)), one table. Nothing runs when nobody uses it, except a short sweep every five minutes.

```mermaid
flowchart LR
  subgraph browser[Browser]
    site[Site<br>Next.js export]
    device[(IndexedDB)]
    worker[Service worker]
  end
  pages[GitHub Pages<br>or CloudFront + S3]
  push[Push services<br>of the browsers]
  rates[Exchange rates<br>api.frankfurter.dev]
  subgraph aws[AWS, one region]
    cognito[Cognito<br>user pool]
    gateway[API Gateway<br>HTTP API]
    lambda[Lambda of the API<br>Python, arm64]
    table[(DynamoDB<br>one table)]
    notify[Lambda for<br>push messages]
    gate[Gate<br>optional Lambda]
    images[(S3<br>photos)]
    timer[EventBridge<br>every 5 minutes]
  end
  pages -->|files| worker --> site
  site <--> device
  site -->|password or passkey| cognito
  site -->|access token| gateway
  gateway -->|public keys for the tokens| cognito
  cognito -->|may this one sign up?| gate
  gate -->|invitation| table
  gateway --> lambda
  timer -->|sweep| lambda
  lambda --> table
  lambda --> images
  lambda -->|delete account, let somebody in| cognito
  site <-->|signed URLs| images
  site --> rates
  table -->|stream of keys| notify
  notify -->|names, devices| table
  notify -->|encrypted| push --> worker
```

[Two pictures](#pictures-of-the-live-site) show the same for the live site, with everything that is optional here.

## The parts

| Part                     | Job                                                                                 | Code                                        |
| ------------------------ | ----------------------------------------------------------------------------------- | ------------------------------------------- |
| Site                     | All screens, all calculation for display, the queue of unsent changes               | `frontend/`                                 |
| Cognito                  | Accounts, passwords, public keys of passkeys, code emails, tokens                   | `infrastructure/cognito.py`                 |
| API Gateway              | Checks tokens, answers CORS preflights, limits the rate                             | `infrastructure/api.py`                     |
| Lambda of the API        | Permissions, validation, money, writing; also the sweep                             | `services/api/`                             |
| Lambda for push messages | Tells people that somebody has changed their balance                                | `services/api/`, `infrastructure/notify.py` |
| Gate                     | Optional: lets only people with an invitation sign up, and only while there is room | `services/api/`, `infrastructure/gate.py`   |
| DynamoDB                 | Everything except pictures                                                          | `infrastructure/dynamodb.py`                |
| S3                       | Photos of receipts, groups and people, private                                      | `infrastructure/images.py`                  |
| CloudFront and S3        | Optional: the site on an address of its own                                         | `infrastructure/hosting.py`, `firewall.py`  |

The browser knows nothing about AWS beyond four addresses and the public key for push messages, which are built in. Without them the site still works, with all data on the device.

## Signing in

The form is part of the site. It talks to Cognito directly; our API never sees a password.

```mermaid
sequenceDiagram
  participant P as Person
  participant S as Site
  participant C as Cognito
  participant A as API
  P->>S: email, password
  S->>C: InitiateAuth
  C-->>S: access token (30 min), refresh token (90 days)
  S->>A: GET /home with the access token
  A-->>S: profile, groups, balances
  Note over S: "Stay signed in" keeps the refresh token,<br>otherwise all tokens stay in memory
  S->>C: GetTokensFromRefreshToken, before the access token ends
  C-->>S: new access token, new refresh token
```

With a passkey only the first step differs: `InitiateAuth` gets the address and answers with a challenge, the device signs it after a look at face, finger or code, and `RespondToAuthChallenge` returns the same tokens. The private key never leaves the device or its password manager.

## Adding an expense

```mermaid
sequenceDiagram
  participant S as Site
  participant Q as Queue on the device
  participant G as API Gateway
  participant L as Lambda
  participant D as DynamoDB
  S->>Q: entry with its own id
  Note over S: shown at once, balances included
  Q->>G: POST /groups/{g}/entries
  G->>L: verified user
  L->>D: read group header
  Note over L: member? valid? shares, change of balances
  L->>D: one transaction: entry, header, activity, my link
  D-->>L: done, or somebody was faster
  L-->>Q: entry and balances
  Q->>S: confirmed
```

- What you see is always the confirmed state with the unsent changes on top. Undo, offline use and corrections after an error all follow from that one idea.
- A lost answer does no harm: the entry has its id from the start, so sending it again returns what is stored.
- The balances are part of the group header and change in the same transaction as the entry. Reading them costs one item, however long the list is.
- If two people change the same entry, the second one gets a 409 and is asked which version to keep. Two people who add entries at the same time do not get in each other's way.

## Push messages

```mermaid
sequenceDiagram
  participant L as Lambda of the API
  participant D as DynamoDB
  participant N as Second Lambda
  participant P as Push service
  participant B as Browser of somebody else
  L->>D: one transaction: entry, header, activity
  D->>N: keys of new activity, up to 20 seconds together
  N->>D: read activity, groups, links, devices
  Note over N: whose balance has changed?<br>muted, archived, left?
  N->>P: one message per person and group, encrypted
  P-->>N: 201, or 410: this device is gone
  N->>D: delete devices that are gone
  P->>B: message
  Note over B: a tap opens the entry
```

- `notices.py` decides who gets which text, `notify.py` reads and sends, `webpush.py` encrypts and signs. An activity record holds what it did to each balance, so nobody has to work it out again.
- Everything about a person is looked up at that moment: whoever has left, muted or archived the group a second before hears nothing.
- The browser subscribes at the service of its maker and gives us the address with `PUT /me/push`. At each start the site compares the two (`lib/push.ts`): a new address, language or key, or a later sign-in, is sent again, and what is left of an earlier sign-out is ended.
- A tap while the app is open does not load it again. The service worker tells the page where to go, the page reads that group again, and an open editor keeps its draft.

[Decisions](decisions.md#push-messages) says why it is built like this.

## Refreshing

The site asks for a group with the last `revision` it knows. If nothing changed, the answer is an empty 204. Otherwise the activity since the last visit tells which entries changed, and only those are sent. There is no open connection: the site refreshes when it is opened, gets the focus, comes back online or has sent something.

## Pictures

```mermaid
sequenceDiagram
  participant S as Site
  participant L as API
  participant B as S3
  Note over S: shrink to JPEG, position data is lost
  S->>L: POST /groups/{g}/images
  L-->>S: signed form, 5 minutes, at most 1 MiB
  S->>B: upload to pending/
  S->>L: PUT /groups/{g}/entries/{e}/image
  L->>B: check it, copy to images/
```

The photo of a person goes the same way, through `/me/images` and `/me/image`, and is only 256 pixels wide. The profile holds its id, and every spot of the account has a copy, like the emoji and the colour. A page can show more than a hundred faces, so groups name only the ids: the site keeps each picture by its id and asks `GET /faces` for the addresses of those it has never seen.

## Time

Nothing is scheduled per person or group.

- **Recurring expenses** are created when somebody opens the group or the home screen. The home screen leaves out groups that this person has never opened, because others can put them into those and leave a lot to create there. Their ids follow from the rule and the date, so two people who do it at the same moment create one entry.
- **The sweep** runs every five minutes. It removes what was deleted 30 days ago and keeps one instance of the Lambda warm.

## Offline

The service worker stores the app pages with everything they and a group can open, so they work without a network. Parts that need a connection anyway (signing in, inviting, payment details) are stored when they are used first. Shortly after the start, each layout loads its editor, details and views ahead of time (`preload` in `mobile/` and `desktop/`), and the service worker stores those too. `import()` such a part in only one place, and import that place only into the page it belongs to: a second one can get files of its own, which nobody has loaded. On a first visit the head of each app page already asks for the data code and the screen of its address (`scripts/build-hints.mjs`), so that they load together with the page. The script knows these parts by the names of their exports, and the build stops when one is missing. With "Stay signed in", groups and entries are kept in IndexedDB. A change is shown before IndexedDB has it, so it is first written to `localStorage` in the same step (`lib/data/journal.ts`): a page that opens after a reload, a closed tab or a crash finishes it, and does so only once. Offline you can read everything and add expenses with photos; other changes need a connection. Trial mode is never offline, because it has no server.

## Code of the API

| Module                                                                                                                               | Job                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| `main.py`                                                                                                                            | Entry point for requests and for jobs                                                                                                  |
| `notify.py`, `notices.py`, `webpush.py`                                                                                              | Entry point, texts and sending of push messages                                                                                        |
| `gate.py`                                                                                                                            | Entry point for Cognito, which asks it before a sign-up when the number of accounts is limited                                         |
| `access.py`, `accounts.py`, `codes.py`                                                                                               | Asking for an account; how many there may be, and emails to the owner of the site; the secret codes in links                           |
| `routes.py`, `schemas.py`, `errors.py`                                                                                               | HTTP: parse, call, answer                                                                                                              |
| `groups.py`, `members.py`, `entries.py`, `rules.py`, `invites.py`, `profile.py`, `devices.py`, `activity.py`, `images.py`, `jobs.py` | What each operation does                                                                                                               |
| `ledger.py`                                                                                                                          | One group: the only way in, what each member sees of it, and the transaction with balances and activity                                |
| `store.py`                                                                                                                           | The only module that knows expressions, conditions and transactions; the layout of the keys is in [Decisions](decisions.md#data-model) |
| `aws.py`, `clock.py`                                                                                                                 | Clients of AWS, the time                                                                                                               |
| `domain/`                                                                                                                            | Money, splits, transfers, schedules, text; no AWS, no I/O                                                                              |

## Code of the site

| Folder                                                  | Job                                                             | May use                                               |
| ------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------- |
| `lib/domain`, `lib/payments`                            | The rules of money, as in Python                                | each other, `client.ts`                               |
| `lib`                                                   | Store, queue, API client, sign-in, formats; no React            | `lib`                                                 |
| `hooks`, `components`                                   | React building blocks                                           | `lib`                                                 |
| `features`                                              | One folder per topic, used by phone and desktop                 | the above                                             |
| `mobile`, `desktop`                                     | The two layouts; the desktop part is loaded from 64rem on       | the above, never each other                           |
| `(app)`, `allow`, `join`, `landing`, `login`, `privacy` | The pages, with what only they need; `landing` is the home page | all of these; `desktop` only through `lib/layouts.ts` |

ESLint enforces the right-hand column, also for `import()`.

Colours, sizes and the few shared classes (`slab`, `word`, `tabs`, `field`) are in `app/globals.css`, the parts that use them in `components`. Look there before writing a new style: all CSS together may have 14 kB. The rules behind the look are in [Decisions](decisions.md#look).

The [table layout](decisions.md#data-model) is part of the decisions, every resource is on the page [Infrastructure](infrastructure.md).

## Pictures of the live site

Both are pages of `architecture.drawio`, which [draw.io](https://app.diagrams.net) opens. After a change there, export the page as PNG with a white background and replace the picture here. Emails, alarms and logs are left out.

![The browser gets the site through the firewall and CloudFront, signs in at Cognito, and talks to the API and to the photos in S3](architecture-user.png)

![A change goes through Git to GitHub. After all green checks Pulumi sets up AWS and the DNS entries at Cloudflare, and GitHub uploads the files of the site](architecture-deployment.png)
