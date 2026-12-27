# Features

FairBuddy splits what a group spends. Adding an expense takes seconds, nobody else needs an account, and a group settles with the fewest payments.

## What it does

### Expenses

- **Add in seconds**: amount, title, save. The keypad calculates (`12,50+8`), and payer, split, date, currency and category are filled in with what is likely.
- **Split** equally, by shares, by amounts, by percent or item by item. Rows you do not touch share the rest. A group can remember its usual split.
- **The odd cent** goes to a different person each time, and the split dialog says to whom.
- **Itemised bills**: name the items, tap who had them; tip and discount follow in proportion. Text copied from a receipt becomes items.
- **Several payers, money back, duplicate** for everything that is not the usual case.
- **Other currencies** with the rate of the day, which is then frozen, or with the amount that your bank charged. A group has one main currency.
- **Repeat** weekly, monthly or yearly.
- **Ten categories, a note and a photo** per entry.
- **Swipe an entry** in the list on a phone: to the right you change it, to the left you delete it, with "Undo". A payment can only be deleted. Opening the entry offers both too.

### People and groups

- **Nobody needs an account.** Add people by name; they can owe, pay and be paid back.
- **Invite** with a link or QR code. Whoever joins can take over the spot that already has their name, with all its entries.
- **Friends** are the people from your groups, with what is open between you over all groups. Add them to the next group with one tap, or hide them.
- **Your photo**, if you like: choose or take one, move and zoom it in a square, and everybody in your groups sees it. Your emoji or initials stay underneath and are back when you remove it. A photo that was seen once is there offline too; changing it needs a connection.
- Name, emoji, colour or photo per group, the photo offline too; pin, mute and archive for yourself.
- **Swipe a group** in the list on a phone: to the right it goes into the archive, to the left you delete it, or leave it if it is not yours. On a desktop each row has two buttons for that. Both are in its settings too.
- The owner can delete a group and restore it for 30 days. Leaving is always possible; an open balance stays with the spot.

### Settling up

- **What you owe and what you get back** stand on the start page, each by itself.
- **Fewest payments**: "Why these payments?" shows how a suggestion comes about, and every person has a page with everything that makes up their balance.
- **Pay** with a PayPal link or QR code, a bank QR code (SEPA, euros), copied bank details, or cash; all of it or a part.
- The receiver confirms a payment or says "not received". It counts from the moment it is recorded.
- **Remind** and **sum up** with a text to share.
- **Whose turn is it?** names who should pay next.

### Finding and understanding

- Search and filters by text, category, payer, date and kind.
- Activity per group and over all groups, with marks for what is new.
- Insights: spending per month, category and person, each a link into the list.

### Notifications

- **When somebody else changes what you owe or get back**, or adds you to a group, your phone or computer tells you: "Mia added Dinner, €48.00. For you: −€16.00". A tap opens the entry, and an open editor keeps its draft.
- **Nothing else**: not what you did yourself, no recurring expenses, no new names or photos. Several changes at once are one message.
- Turn them on per device in Settings, or when the page Activity offers it, once. They need an account and "Stay signed in"; on an iPhone FairBuddy has to be on the home screen.
- **Mute** a group for yourself. Archived groups are silent, too.

### Safety net

- **Undo** after every change, deleted entries can be restored for 30 days, and each entry has its history with "Bring back".
- **Offline**: read everything, add expenses; they are sent when you are back. What cannot be saved then is listed in its group, or above your groups if you are no longer in it.
- **Your data**: CSV export, JSON backup and restore.

### Everywhere

- **Without an account** everything about your own groups works and stays on the device; example data shows how it looks. Later it moves to an account; one that has a profile already keeps its name and its look.
- **Desktop**: a ledger with a detail pane, keyboard shortcuts, a command palette that understands `pizza 24,50 @mia #food`, deleting several entries at once, receipts by drag and drop or paste, a printable statement.
- **Yours**: six accent colours, light, dark or like the system, comfortable or compact lists, English and German.
- **Accessible**: WCAG 2.2 AA, by keyboard, with a screen reader, zoomed, with reduced motion.
- Installs as an app from the browser.

### Account

Sign up with email and password, change both, reset the password, sign out here or everywhere, delete the account.

**By invitation**: where the owner of the site [limits the accounts](deployment.md#only-people-you-know), whoever opens an invite to a group signs up right away. Everybody else asks with email and name; the owner gets an email with a link and lets them in with one tap. Then a password for the start arrives by email, and the first sign-in asks for one of their own. Whoever has an account already gets no email, and only the owner is told so; who has lost the start password asks once more. The page to sign up and the end of Settings say how many people there is room for. When all places are taken, trying it without an account still works.

**Passkeys**: after the first sign-in add one, and from then on sign in with face, finger or device code. Settings lists them and removes them, also in a browser that cannot use them. The password stays as the way back.

## What it does not do, and why

| Not built                                                                         | Reason                                                                                                                                                                |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in with Google, Apple or phone                                               | Email only; that is one provider less to trust and to maintain                                                                                                        |
| Codes by email instead of a password                                              | They need an own email sender and protection against somebody registering your address first                                                                          |
| A second factor after the password (MFA)                                          | It would cost everybody time at every sign-in. Only the sign-in with a [passkey](decisions.md#identity) has two factors; the password alone still opens every account |
| Notifications by email                                                            | They need a verified sender and a way to unsubscribe. Notifications on the device and the reminder texts cover the need                                               |
| Notifications for everything else, quiet hours, a number on the app icon          | Too many messages get turned off. Phones have a mode for quiet hours, and Safari crashed on the number                                                                |
| Friend requests, finding people by email                                          | It would tell strangers who has an account                                                                                                                            |
| Moving money, bank connections                                                    | Regulated                                                                                                                                                             |
| Swiss QR bill, Revolut and Wise links                                             | No documented format for personal links; the field "Other" takes any text                                                                                             |
| Photos of people without an account                                               | Nobody should upload a picture of somebody else. They keep their initials                                                                                             |
| Payment details for people without an account                                     | A member could redirect the money of others                                                                                                                           |
| Reading receipts from photos                                                      | Cost and privacy; pasted text gives most of it                                                                                                                        |
| Import from Splitwise or CSV                                                      | The real export format is not verified; "Save and new", quick add and the backup cover entry in bulk                                                                  |
| One payment over several groups                                                   | Groups can have different currencies and members                                                                                                                      |
| Editing payments                                                                  | Delete and record again; the history stays clear                                                                                                                      |
| Insights over all groups                                                          | Currencies must not be added up                                                                                                                                       |
| A switch for "simplify debts"                                                     | Two answers to who owes whom; "Why these payments?" and recording any other payment solve it                                                                          |
| Comments, budgets, own categories, native apps, live updates, tracking, paid tier | A different product, or upkeep without value                                                                                                                          |

## Tickets

| #   | Ticket                                   | What came of it                                                                                                           |
| --- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Collect features and define architecture | This page, [architecture](architecture.md), [decisions](decisions.md)                                                     |
| 8   | add_item                                 | `store.add_item` writes only if the item is new, so a repeat changes nothing                                              |
| 9   | delete_item                              | `store.delete_item` marks entries as deleted and removes other items                                                      |
| 10  | update_item                              | `store.update_item` checks the version, so no change gets lost                                                            |
| 34  | Release notes and process                | [Releasing](releasing.md), the workflow **Release**, the version in Settings                                              |
| 40  | Define protected infrastructure          | [Infrastructure](infrastructure.md#what-must-never-be-lost), and a test that knows every resource                         |
| 43  | Docs structure                           | [Documentation](README.md)                                                                                                |
| 47  | Only allow signed commits                | [Rules for `main`](releasing.md#rules-for-main), a hook, `./buddy.sh repo signing`. An admin has to apply the rules once  |
| 62  | Resilience                               | pyresilience [is not used](decisions.md#resilience); timeouts, retries, conditional writes and a queue in the browser are |
| 67  | Add group                                | New group with its people in one step                                                                                     |
| 68  | Add user                                 | The profile is made at the first sign-in                                                                                  |
| 69  | Add user to group                        | By name, by link or QR code, and by taking over a spot                                                                    |
| 70  | Delete group                             | By the owner, restorable for 30 days                                                                                      |
| 71  | Delete user                              | Personal data goes, the balances of the groups stay                                                                       |
| 72  | Delete user from group                   | Without entries the spot goes; settled it is archived; otherwise it stays open                                            |
| 73  | Edit group                               | Settings of the group, with a check for changes at the same time                                                          |
| 74  | Edit user                                | Profile, name per group, payment details                                                                                  |
| 75  | Create API Gateway with Pulumi           | [API](api.md); only what is below `/public/` works without signing in                                                     |
| 76  | Create Cognito authorizer with Pulumi    | Only access tokens of our own client are accepted                                                                         |
| 77  | Add /auth or /login                      | `/login/` with all steps; [an account by hand](deployment.md#create-an-account-by-hand)                                   |
| 79  | Use Infracost                            | It does not support Pulumi: [costs](costs.md) and a budget instead                                                        |
| 110 | Simple start page                        | The landing page                                                                                                          |
| 112 | CI should only use the buddy script      | Yes, and [a test keeps it so](testing.md#layers)                                                                          |
| 157 | Wordmark with a ruled and accent split   | On the start page, in the sidebar, and on a phone at the end of the settings                                              |

## The wishlist of ticket 1

| Wish                                                     | Where                                                                                     |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Login, logout                                            | [Account](#account)                                                                       |
| Create, delete, join, quit groups; group picture         | [People and groups](#people-and-groups)                                                   |
| Add, delete, invite friends; QR code                     | [People and groups](#people-and-groups); hiding replaces deleting                         |
| Activity log                                             | [Finding and understanding](#finding-and-understanding)                                   |
| Expenses with title, amount, date, picture, notes, split | [Expenses](#expenses)                                                                     |
| Categories, recurring expenses, currencies and rates     | [Expenses](#expenses)                                                                     |
| Settle debts                                             | [Settling up](#settling-up)                                                               |
| Notifications by email and push                          | Push: [Notifications](#notifications). Email is [not built](#what-it-does-not-do-and-why) |
| Settings, language, support, logout                      | [Everywhere](#everywhere), and a help link in Settings                                    |
