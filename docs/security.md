# Security

FairBuddy knows who spent what with whom, and the bank details of those who enter them. It never moves money. Please report problems [privately](../SECURITY.md).

## Threats and controls

| Threat                                     | Control                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reading the group of others                | The only way to a group in the code is its header plus a spot of the caller; otherwise 404. One test walks every route as a stranger and as a former member                                                                                                                                                                                                                                                                        |
| Acting as somebody else                    | Who acts comes only from the token                                                                                                                                                                                                                                                                                                                                                                                                 |
| Using a wrong token                        | API Gateway checks issuer, client and expiry, and asks for a scope that only access tokens have                                                                                                                                                                                                                                                                                                                                    |
| Guessing passwords                         | At least 12 characters; Cognito slows down repeated tries. A [passkey](decisions.md#identity) cannot be guessed                                                                                                                                                                                                                                                                                                                    |
| Fake sign-in pages                         | A passkey works only on our domain. A password can still be given away                                                                                                                                                                                                                                                                                                                                                             |
| A stolen session that adds a passkey       | Removing a passkey does not end [the sessions that it has opened](#passkeys), so the site ends them after a new password and otherwise offers it. After ten minutes a new passkey needs the password                                                                                                                                                                                                                               |
| Finding out who has an account             | No search by name or email. Cognito gives the same answer for unknown addresses at sign-in with a password and at reset. Sign-up says that an address is taken, and a sign-in with a passkey lets a stranger tell an account that has none. [Asking for access](#who-gets-an-account) has the same answer for everybody. "Forgot password" answers differently for somebody who was let in and has not used the start password yet |
| Guessing or leaking an invitation          | 128 random bits, 30 days, 5 requests per second. The code stands after `#` in the link, so it reaches no server and no log. The owner can reset it, and it ends by itself when the owner removes somebody who has an account                                                                                                                                                                                                       |
| Collecting bank details                    | Only visible to a member who owes the person money at that moment, and only in a group that the person has opened. Never cached, never logged                                                                                                                                                                                                                                                                                      |
| Manipulated payment links and QR codes     | No web address is ever stored. Links are built from checked parts: a name of letters and digits, a whole amount, a known currency                                                                                                                                                                                                                                                                                                  |
| Changed bank details                       | The payment screen warns when the details have ever been different                                                                                                                                                                                                                                                                                                                                                                 |
| Hostile input                              | Size limits before parsing, strict types, unknown fields refused, limited lists. The [pixels of every picture](api.md#limits) are limited and read from the file itself: a small file can hold one that needs gigabytes of memory                                                                                                                                                                                                  |
| Script injection                           | React escapes all text, and a content security policy allows only our own scripts, by hash                                                                                                                                                                                                                                                                                                                                         |
| Changes that nobody notices                | Every change writes an activity in the same transaction, with the state before it; undo for 30 days                                                                                                                                                                                                                                                                                                                                |
| Pictures of people who do not want it      | Everybody uploads only their own photo; people without an account keep their initials. The address of a photo is given only to people who share a group with its owner at that moment                                                                                                                                                                                                                                              |
| Reading along on a lost or borrowed device | [Push messages](#push-messages) need "Stay signed in" and end with the sign-in. "Sign out everywhere" and a new password remove all devices, and older sessions cannot add one again                                                                                                                                                                                                                                               |
| Making our server call other addresses     | A device can only name an address of the push services of Google, Apple, Mozilla and Microsoft: HTTPS, no port, no other host. We follow no redirect and show nobody the answer                                                                                                                                                                                                                                                    |
| Messages from strangers                    | Changes are only sent to people who have opened the group. "Ben added you to a group" does not contain the name of the group, and nobody gets more than three messages at a time                                                                                                                                                                                                                                                   |
| Overload and cost                          | Limits per second at the API and for the table, alarms within minutes, and a log that says [which account](runbook.md#find-and-lock-out-an-account) sends the requests                                                                                                                                                                                                                                                             |
| Stolen developer access                    | `main` takes only [signed commits through pull requests](releasing.md#rules-for-main); actions are pinned by hash; secrets are searched for in the whole history                                                                                                                                                                                                                                                                   |

## Who gets an account

With `fairbuddy:maxAccounts`, an account needs an invitation to a group or the OK of the owner. [How it works](api.md#access).

- **Cognito itself refuses the others**, because the browser signs up there and not at our API. It asks a Lambda, which lets nobody in when anything goes wrong. The browser learns only one of three words, never the text of an error.
- **The link in the email to the owner is the key.** It has 128 random bits, works once and ends after 30 days. Whoever can read that mailbox can let people in, up to the limit, and nothing more. Opening the link changes nothing; only the button does. The code stands after `#`, so it reaches no log.
- **A stranger writes into that email** their address, in a strict form that cannot look like a web page: before the `@` only letters, digits and `. _ % + ' -`, and no `www.` at the beginning. Their name is only on the page behind the link, because a mail program could make a link of it. The subject is always the same. 20 of these emails a day are the most for the whole site. They stay in the mailbox of the owner until somebody deletes them there.
- **A stranger does not learn who has an account by asking.** The API does not even look, and tells the owner about every new request. Only after **Allow** does the page say so to the owner, and then no email is sent. Somebody who has not used the start password yet gets a new one.
- **An address gets no email before the owner has allowed it.** The start password in it works for 30 days and only once: Cognito then asks for one of their own.
- The API may create accounts and count them, but not read, change or delete one. The Lambda at the gate may count them, look up an invitation and its group, and note when it has written to the owner.

## Tokens in the browser

|                          | "Stay signed in" off | on                                           |
| ------------------------ | -------------------- | -------------------------------------------- |
| Access token, 30 minutes | in memory            | in memory                                    |
| Refresh token, 90 days   | in memory            | `localStorage`                               |
| Groups and entries       | in memory            | IndexedDB                                    |
| Photos of people         | in memory            | IndexedDB                                    |
| Push messages            | not possible         | the address of this device in `localStorage` |
| Ends                     | when the tab closes  | after sign-out or 90 days                    |

At first the option is off on GitHub Pages, for the reason [below](#the-shared-origin), and on when the [stack hosts the site](deployment.md#an-address-of-its-own), because that address belongs to FairBuddy alone. After that, the last choice of the person counts. When it is off and a reload has signed somebody out, the sign-in page says why.

The site loads photos of people with `cache: "no-store"`, and S3 sends them with that header too: the browser would keep a copy that signing out does not delete.

A change is also in `localStorage` for the moment until IndexedDB has it, and only with the option on; signing out or another person's sign-in deletes it as well.

Each refresh token works once; 30 seconds later the old one is worthless. Signing out ends it at Cognito. "Everywhere" does the same for all devices; an access token that is already out still works for up to 30 minutes.

When a session ends from outside, for example because the password was changed on another device, the offline copy stays until somebody signs in here, so that expenses which were not sent yet are not lost. Another person's sign-in deletes it.

Tokens never go into an address, a log or a message between tabs. Whoever signs in with another account on the same device gets an empty store first.

### Passkeys

A passkey opens the account until it is removed, whatever happens to the password. So the site says how many there are after a new password and before "Sign out everywhere". AWS does not say that removing a passkey ends the sessions that it has opened, so we assume that they go on. Right after a new password the site ends them by itself; at other times it says that they stay and offers "Sign out everywhere".

After somebody adds a passkey or signs in with one, the browser remembers the email address, the account id and the ids of the passkeys in `localStorage`, also with "Stay signed in" off and after signing out, so that the next sign-in is one tap. On [a shared origin](#the-shared-origin) the other sites there can read this, too. With the option off, a passkey of a phone or a security key leaves nothing on the computer. "Another account" on the sign-in page forgets everything.

The home page offers a passkey only with "Stay signed in" on: on a borrowed device it would stay with the owner of the device, who could then open the account.

### The shared origin

`https://nobuddy.org` is one origin for all sites of the organisation. Browsers separate storage by origin, not by path, so a script on any of these sites could read what FairBuddy stores: the refresh token of "Stay signed in", offline data, the email address of somebody with a passkey, and everything in trial mode. The permission for notifications also counts for the whole origin: another site there could read the [push messages](#push-messages) that are on display, or end them. It cannot send any, and the browser names only `nobuddy.org` as the sender. The same is true for every `https://<owner>.github.io`.

That is why the option is off at first on such an address, why it says what it does, and why the token can be used only once and can be revoked. Passkeys belong to the host, too: another site there could ask for one, though the person would have to confirm it. This makes the damage smaller but does not remove the cause. The cure is an address that FairBuddy has for itself: [hosting with CloudFront](deployment.md#an-address-of-its-own) or a custom domain. Whoever runs FairBuddy for more than friends should do that.

Two things do not help. Cookies that scripts cannot read need a server on the same domain. Encrypting the token needs a key, which would lie in the same storage.

## Push messages

- **Only the browser can read them.** They are encrypted for its key (RFC 8291). The push service of its maker sees the address of the device, the time, the size and which site has sent it. We send no subject for grouping (`Topic`), because the same one for all members would tell who shares a group.
- **They can be read on the lock screen**: the name of the group, of whoever did something, the title and amounts. Notes, photos, bank details, email addresses and whole balances are never in them. iPhones and Android can hide the text until the phone is unlocked.
- **They end like the session**, 90 days after the sign-in at the latest. Signing out here ends them here at once, also without a connection: the browser itself does it. Signing out everywhere asks the server first and says so when that fails.
- **Who sends them cannot read bank details.** The second Lambda is the only part that talks to other companies. Its role may read groups, but of the items of a person only whether a group is seen, archived or muted, and it can change nothing except deleting devices.
- **Its private key** is in its settings and in the encrypted state of Pulumi. With the key alone nobody can send anything, because the address and the keys of a device are needed, too. The runbook says how to [change it](runbook.md#change-the-key-of-the-push-messages).

## Content security policy

The build puts a policy into every page: nothing is allowed except our own files, the API, Cognito, the image bucket and the exchange rate service. Inline scripts are allowed one by one by their hash; inline styles are allowed.

A page on GitHub Pages cannot forbid being shown inside a frame, because that needs an HTTP header. With CloudFront hosting it does.

## In AWS

- The Lambda of the API may use [exactly its own table, bucket and log group](infrastructure.md#who-may-do-what). It reads no secrets; it has none. Only the Lambda for [push messages](#push-messages) has one, its key.
- All buckets block public access and refuse plain HTTP. Pictures are reached through signed addresses that end after an hour.
- Data is encrypted at rest with keys of AWS, and always on the way.
- A stack with real data is [protected against deletion](infrastructure.md#what-must-never-be-lost).

## Personal data

| Where          | What                                                                                                                                                                                                                                                         |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cognito        | Email address, password (as a hash), public keys and names of passkeys, times of sign-in                                                                                                                                                                     |
| Table          | Name, emoji, id of the photo, payment details if entered, groups, entries, activity; for push messages the address, keys and language of each device; of people who ask for access, the email address and the name, until the owner allows it or for 30 days |
| Bucket         | Photos of receipts, groups and people; the position is removed on the device                                                                                                                                                                                 |
| Log, 14 days   | Per request the account id, method, status, duration and size; for errors also the route. No path, IP address, email address, name, amount, code, token or bank details. When a push message fails, only the push service and its answer                     |
| Other services | The exchange rate service sees two currencies and a date, and the address of the device. PayPal is contacted only when somebody opens a link. With notifications on, the push service of the browser gets [encrypted messages](#push-messages)               |

There is no tracking and no advertising.

**Deleting an account** removes the login, the profile with its photo, the payment details, the devices for push messages and the link to all groups. The old version of the photo is erased after one to three days. The spots stay with their name and balance, because the others still need them; the names in older activity stay, too. The dialog says so before. The log forgets the account id after 14 days, and restore points of the table end after 35.

## What we accept

- If [GitHub deploys](deployment.md#after-every-merge), whoever can change `main` decides what the app does, and with that has everything people have entered. The role for it can neither read nor delete the data directly, but the code that it installs can. The [rules for `main`](releasing.md#rules-for-main) ask for no approval by a second person. So they protect against mistakes, such as a push past the tests, but not against somebody who may write to the repository. Against that only a second factor at GitHub helps, and few people with that right.
- Whoever may push to the repository, to any branch, can read its secrets with a workflow of their own. With `CLOUDFLARE_DNS` they could lead the domain of the site, and every other one of that zone, to a server of theirs. People would type their passwords there, and passkeys would work, too. An organisation secret can be read like that from every repository that it is shared with. The key for AWS is safer: nobody stores it, and AWS gives it only to `main`.
- The password alone opens an account, also one with passkeys, and so does access to its mailbox. Only the sign-in with a passkey has two factors.
- A stolen access token can add a passkey, change the email address or delete the account within its 30 minutes. The password that Settings asks for before each of these stops somebody with a borrowed device, not somebody who talks to Cognito directly, and Cognito sends no email about a new passkey.
- Within its 30 minutes, a stolen access token can also add a device, which then gets push messages for up to 90 days. "Sign out everywhere" and a new password end that.
- Everybody in one of your groups can put you into another one, and each time you are told "Ben added you to a group", with the name that this person has chosen. A new message takes the place of the last one. Once there are ten groups that you have not opened, nobody can add you to more, so your account cannot be filled up.
- A push message that is already on its way still arrives, for up to a day, also after somebody has left or muted the group.
- The address of a device where somebody has signed out stays in our table until the next message, or until 90 days after the sign-in.
- Every member can change every entry of a group. History and undo make up for it.
- A member could add an expense just to owe somebody, and then see their payment details. This works only in a group that the person has opened, never in one that somebody has just put them into. The expense stays in the activity, unless somebody deletes the group or removes the person.
- Whoever has loaded a photo keeps it, and its address works for up to an hour after they have left the group. One that is replaced or removed cannot be loaded any more.
- People see your photo as soon as they share a group with you. Everybody in one of your groups can put you into another one, so that can be before you have opened it. The privacy page says so, and the profile says that everyone in your groups sees it. You can leave the group or remove the photo.
- If S3 fails at the very moment a photo is replaced or removed, the request fails and the old file stays there until it is repeated. If nobody does, that of a person goes with the next change of the photo or with the account, that of a group with the group. Nobody gets an address for it any more.
- Whoever has the link of an invitation can take over an open spot. Members see it, and the owner can remove them, which also ends the link.
- A progressive JPEG can hold thousands of passes and so be slow to draw at any size, but we do not refuse it, because we could not check whether Safari writes its pictures that way.
- Who has seen bank details once can remember them.
- On GitHub Pages the site can be shown in a frame, and other sites of the same owner share the storage.
- Uploads that are never attached are erased after two to four days. The API shows them to nobody.
- One account can use up the limits for everybody, because they count for the whole API. The log says which one it is.
- Without [SES](deployment.md#more-than-50-new-accounts-a-day), all codes and start passwords come out of 50 emails a day. A stranger who signs up 50 times with invented addresses uses them up, and until the next day nobody can sign up or reset a password. With a limit of accounts, invented addresses need a valid invitation, because the gate refuses everybody else before Cognito sends anything. But whoever knows the addresses of some accounts can still use up the 50 with "Forgot password": Cognito takes [5 to 20 such requests per person and hour](https://docs.aws.amazon.com/cognito/latest/developerguide/quotas.html). Then nobody gets a code or a start password until 9:00 UTC. Signing in still works, and so do requests to the owner, which come from SNS.
- "Forgot password" has another answer for somebody who was let in and has not used the start password yet. So a stranger can find out that such an address has an account, until its owner signs in for the first time. Cognito gives us no way to change that.
- When deleting an account fails halfway and nobody tries again, the [sweep](architecture.md) removes what is left in the table two days later. The sign-in at Cognito stays, because only the person can delete it, but nothing hangs on it any more.
- The limit of accounts is not exact, because Cognito only estimates their number. An address that never typed in its code counts, too, so whoever has an invitation can fill the places with invented ones. The owner hears of it at 80 %, and can delete them and reset the invitation.
- A stranger can use up the 20 requests of a day, and then nobody else can ask until the next one. Invitations still work.
