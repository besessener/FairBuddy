# Security

FairBuddy knows who spent what with whom, and the bank details of those who enter them. It never moves money. Please report problems [privately](../SECURITY.md).

## Threats and controls

| Threat                                 | Control                                                                                                                                                          |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Reading the group of others            | The only way to a group in the code is its header plus a spot of the caller; otherwise 404. One test walks every route as a stranger and as a former member      |
| Acting as somebody else                | Who acts comes only from the token                                                                                                                               |
| Using a wrong token                    | API Gateway checks issuer, client and expiry, and asks for a scope that only access tokens have                                                                  |
| Guessing passwords                     | At least 12 characters; Cognito slows down repeated tries                                                                                                        |
| Finding out who has an account         | No search by name or email. Cognito gives the same answer for unknown addresses at sign-in and reset; at sign-up it says that an address is taken                |
| Guessing or leaking an invitation      | 128 random bits, 30 days, 5 requests per second. The code stands after `#` in the link, so it reaches no server and no log; the owner can reset it               |
| Collecting bank details                | Only visible to a member who owes the person money at that moment, never cached, never logged                                                                    |
| Manipulated payment links and QR codes | No web address is ever stored. Links are built from checked parts: a name of letters and digits, a whole amount, a known currency                                |
| Changed bank details                   | The payment screen warns when the details have ever been different                                                                                               |
| Hostile input                          | Size limits before parsing, strict types, unknown fields refused, limited lists                                                                                  |
| Script injection                       | React escapes all text, and a content security policy allows only our own scripts, by hash                                                                       |
| Changes that nobody notices            | Every change writes an activity in the same transaction, with the state before it; undo for 30 days                                                              |
| Overload and cost                      | Limits per second at the API, a warning when the budget is nearly used                                                                                           |
| Stolen developer access                | `main` takes only [signed commits through pull requests](releasing.md#rules-for-main); actions are pinned by hash; secrets are searched for in the whole history |

## Tokens in the browser

|                          | "Stay signed in" off (default) | on                        |
| ------------------------ | ------------------------------ | ------------------------- |
| Access token, 30 minutes | in memory                      | in memory                 |
| Refresh token, 90 days   | in memory                      | `localStorage`            |
| Groups and entries       | in memory                      | IndexedDB                 |
| Ends                     | when the tab closes            | after sign-out or 90 days |

Each refresh token works once; 30 seconds later the old one is worthless. Signing out ends it at Cognito. "Everywhere" does the same for all devices; an access token that is already out still works for up to 30 minutes.

When a session ends from outside, for example because the password was changed on another device, the offline copy stays until somebody signs in here, so that expenses which were not sent yet are not lost. Another person's sign-in deletes it.

Tokens never go into an address, a log or a message between tabs. Whoever signs in with another account on the same device gets an empty store first.

### The shared origin

`https://nobuddy.org` is one origin for all sites of the organisation. Browsers separate storage by origin, not by path, so a script on any of these sites could read what FairBuddy stores: the refresh token of "Stay signed in", offline data, and everything in trial mode. The same is true for every `https://<owner>.github.io`.

That is why the option is off by default, why it says what it does, and why the token can be used only once and can be revoked. This makes the damage smaller but does not remove the cause. The cure is an address that FairBuddy has for itself: [hosting with CloudFront](deployment.md#an-address-of-its-own) or a custom domain. Whoever runs FairBuddy for more than friends should do that.

Two things do not help. Cookies that scripts cannot read need a server on the same domain. Encrypting the token needs a key, which would lie in the same storage.

## Content security policy

The build puts a policy into every page: nothing is allowed except our own files, the API, Cognito, the image bucket and the exchange rate service. Inline scripts are allowed one by one by their hash; inline styles are allowed.

A page on GitHub Pages cannot forbid being shown inside a frame, because that needs an HTTP header. With CloudFront hosting it does.

## In AWS

- The Lambda may use [exactly its own table, bucket and log group](infrastructure.md#who-may-do-what). It reads no secrets; there are none.
- All buckets block public access and refuse plain HTTP. Pictures are reached through signed addresses that end after an hour.
- Data is encrypted at rest with keys of AWS, and always on the way.
- A stack with real data is [protected against deletion](infrastructure.md#what-must-never-be-lost).

## Personal data

| Where          | What                                                                                                                                         |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Cognito        | Email address, password (as a hash), times of sign-in                                                                                        |
| Table          | Name, emoji, payment details if entered, groups, entries, activity                                                                           |
| Bucket         | Photos of receipts and groups; the position is removed on the device                                                                         |
| Log, 14 days   | Route, status, duration; no names, amounts, codes, tokens or bank details                                                                    |
| Other services | The exchange rate service sees two currencies and a date, and the address of the device. PayPal is contacted only when somebody opens a link |

There is no tracking and no advertising.

**Deleting an account** removes the login, the profile, the payment details and the link to all groups. The spots stay with their name and balance, because the others still need them; the names in older activity stay, too. The dialog says so before. Restore points of the table end after 35 days.

## What we accept

- Every member can change every entry of a group. History and undo make up for it.
- A member could add an expense just to owe somebody, and then see their payment details. It shows in the activity, and only invited people get that far.
- Whoever has the link of an invitation can take over an open spot. Members see it, and the owner can remove them and reset the link.
- Who has seen bank details once can remember them.
- On GitHub Pages the site can be shown in a frame, and other sites of the same owner share the storage.
- Uploads that are never attached stay for a day.
