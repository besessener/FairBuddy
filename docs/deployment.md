# Deployment

There are three ways to run FairBuddy.

| Way           | You need                              | People get                                                 |
| ------------- | ------------------------------------- | ---------------------------------------------------------- |
| Pages only    | A fork                                | The site, with all data on each device                     |
| Pages and AWS | A fork and an AWS account             | Accounts and shared groups; the site stays on GitHub Pages |
| All in AWS    | A fork or a clone, and an AWS account | The same, and the site on an address of its own            |

[Costs](costs.md) has the prices.

## Pages only

1. Fork the repository, and allow workflows in the tab **Actions**.
1. **Settings, Pages, Source**: choose **GitHub Actions**.
1. Start the workflow **Deploy Pages**.

The site is at `https://<owner>.github.io/FairBuddy`.

## With AWS

You need the tools of `./boot.sh`, an AWS account, and the right in it to create the [resources](infrastructure.md). For the access log of the API that includes `logs:CreateLogDelivery`, `logs:PutResourcePolicy` and [a few more](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-logging.html). For push messages it includes `lambda:CreateEventSourceMapping` with its siblings for reading, changing and deleting, `dynamodb:UpdateTimeToLive` and `dynamodb:DescribeTimeToLive`.

### 1. Log in

Use a profile or environment variables that the AWS tools understand, for example:

```bash
uv run aws configure sso --profile fairbuddy
export AWS_PROFILE=fairbuddy
```

### 2. Create the bucket for the state

Pulumi remembers in this bucket what it has created. Bucket names are unique in the whole world, so take one of your own. One bucket is enough for all your stacks. Old versions of the state go after 30 days, the current one never.

```bash
STATE_BUCKET=example-pulumi-state ./buddy.sh pulumi init-backend
export PULUMI_BACKEND_URL=s3://example-pulumi-state
```

Without `PULUMI_BACKEND_URL` everything uses the bucket of the original project.

### 3. Choose a name and a passphrase

```bash
export STACK=home
export PULUMI_CONFIG_PASSPHRASE='a long passphrase from your password manager'
export SITE_URL=https://<owner>.github.io/FairBuddy
```

- **`STACK`** names the deployment. All names in AWS start with `fairbuddy-<stack>`, so several stacks live side by side in one account and one state bucket. Allowed are up to 30 lower-case letters, digits and hyphens.
- **The passphrase** protects secret settings in the state. If it is lost, so are they.
- The stack `dev` belongs to the original project: `infrastructure/Pulumi.dev.yaml` holds a check value that fits only its passphrase. Take another name, or remove the line `encryptionsalt` from that file first.

### 4. Deploy

```bash
./buddy.sh pulumi deploy
```

It builds the Lambdas, creates the stack if it does not exist, shows what will change and asks. A first deployment takes a few minutes.

### 5. Tell the site

```bash
./buddy.sh pulumi publish-outputs
```

prints six `gh variable set` commands. Run them in your fork, then start the workflow **Deploy Pages**.

| Repository variable   | Stack output          |
| --------------------- | --------------------- |
| `API_URL`             | `api_url`             |
| `AUTH_URL`            | `auth_url`            |
| `USER_POOL_CLIENT_ID` | `user_pool_client_id` |
| `IMAGES_URL`          | `images_url`          |
| `PASSKEY_DOMAIN`      | `passkey_domain`      |
| `PUSH_KEY`            | `push_key`            |

None of them is a secret: `PUSH_KEY` is only the public half of the key for push messages. If a deployment replaces the API, the user pool client, the image bucket or this key, set them again. `LEGAL_URL` is optional and comes from you: a page of yours that says who is responsible for the site. The site then links to it as "Legal notice". In Germany, for example, a public site usually needs one.

Without `PASSKEY_DOMAIN` nobody can add a passkey or sign in with one on this site; Settings still lists and removes those that an account has. Without `PUSH_KEY` the site offers no notifications.

### 6. Check

```bash
./buddy.sh pulumi smoke
```

asks every address whether it [answers as it should](testing.md#smoke-test). Then go through the [checklist](runbook.md#after-the-first-deployment) once.

## An address of its own

All Pages sites of one owner share one origin, for example `https://<owner>.github.io`. Browsers keep data per origin, so every other site there can read what FairBuddy stores, the token of "Stay signed in" included. An own address ends that. It also works without GitHub.

The stack can host the site itself, in a private bucket behind CloudFront:

```bash
HOST_SITE=true ./buddy.sh pulumi deploy
./buddy.sh pulumi publish-site
```

The first command creates everything in one go and prints `site_url`, an address such as `https://d111111abcdef8.cloudfront.net`. The API and the image bucket accept it at once; for passkeys, [deploy once more](#passkeys) with this address. The second one builds the site for exactly this stack, uploads it and clears the cache. Repeat it for every new version; no repository variables are needed. With `NEXT_PUBLIC_LEGAL_URL` before the second one, the site links to your legal notice. Sign-in differs in one point: "Stay signed in" is [on at first](security.md#tokens-in-the-browser). The privacy page names Amazon instead of GitHub.

- `HOST_SITE=true` belongs to every later deployment, too. The first one also writes the setting to `infrastructure/Pulumi.<stack>.yaml`; as long as you keep that file, you do not have to repeat it.
- Do not set it to `false` later without a thought: the address is lost for good, and with it what people stored on their devices under it.
- AWS may ask a new account to be verified before it allows CloudFront. The error message names the support form.

### A domain of your own

It needs a certificate, which the stack brings along, and two DNS entries.

**With your DNS at Cloudflare** the stack makes both, and removes them when you destroy it:

1. Create an API token at Cloudflare with the template **Edit zone DNS**, only for the zone of your domain. It can change every entry of that zone; Cloudflare has no smaller right.
1. Set the domain and the ID of the zone, which Cloudflare shows in the overview of the domain, and deploy:

```bash
export CLOUDFLARE_API_TOKEN='the token'
pulumi config set fairbuddy:domain money.example.com --stack "$STACK" --cwd infrastructure
pulumi config set fairbuddy:cloudflareZone 0123456789abcdef0123456789abcdef --stack "$STACK" --cwd infrastructure
./buddy.sh pulumi deploy
```

If [GitHub deploys](#after-every-merge), store the token there as the secret `CLOUDFLARE_DNS`, too. Entries that are already there [have to be taken over](https://www.pulumi.com/registry/packages/cloudflare/api-docs/dnsrecord/#import) or removed first.

**With your DNS somewhere else** set only `fairbuddy:domain`. The deployment names a DNS entry and waits until you have added it. After 20 minutes it gives up; then deploy again, and it goes on with the same entry. So do this from your machine, not through GitHub. Then add a second one. Both have the type `CNAME`:

| Name                                       | Target                                                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| What the deployment says, starting with \_ | What it says, ending with `acm-validations.aws`                                 |
| `money.example.com`                        | What `site_record` in the outputs says, such as `d111111abcdef8.cloudfront.net` |

- Leave the first one there for good: AWS renews the certificate with it. `certificate_record` in the outputs names it again.
- A stack that you create anew has a new address, so change the second one then.
- Remove both after you have destroyed the stack. An entry that leads nowhere can be taken over by somebody else.

In both cases:

- Publish the site again, so that it knows its new address.
- The domain is also the one for [passkeys](#passkeys), unless `passkeyDomain` names another. Remove that setting, or think of [those who already have one](runbook.md#the-address-of-the-site-changes).
- The address of CloudFront goes on working, except for passkeys. A tap on a push message can lead to the domain.
- With `cloudflareZone`, if [GitHub deploys](#after-every-merge), it does this after the merge of the setting, too. Run `init-github` again before, if you did so when there was no `domain` yet.

A site on GitHub Pages can have a [custom domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site), too; then deploy again with the new `SITE_URL`.

Data on a device does not move from one address to another. Anyone who used FairBuddy without an account exports a backup in Settings at the old address and restores it at the new one.

## Settings

Set them with `pulumi config set fairbuddy:<name> <value> --stack "$STACK"` in the folder `infrastructure`, then deploy.

| Setting                         | Default                              | Meaning                                                                                                                                                                                                                                                  |
| ------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `siteUrl`                       | `https://nobuddy.org/FairBuddy`      | Where the site is; its origin may use the API. `SITE_URL` sets it                                                                                                                                                                                        |
| `hostSite`                      | `false`                              | Host the site with CloudFront. `HOST_SITE` sets it                                                                                                                                                                                                       |
| `freePlan`                      | `false`                              | With `hostSite`: [the free plan of CloudFront](costs.md#hosting-with-cloudfront), with the firewall that it asks for. An account has at most three such plans, and none while it uses the AWS Free Tier                                                  |
| `domain`                        | none                                 | With `hostSite`: [a domain of your own](#a-domain-of-your-own) for the site                                                                                                                                                                              |
| `cloudflareZone`                | none                                 | With `domain`: ID of the zone at Cloudflare in which the stack makes the DNS entries                                                                                                                                                                     |
| `passkeyDomain`                 | `domain`, else the host of `siteUrl` | Where [passkeys](#passkeys) work. `PASSKEY_DOMAIN` sets it                                                                                                                                                                                               |
| `boundary`                      | `false`                              | `true` limits every role of the stack, so that [GitHub can deploy it](#after-every-merge) and not give itself more. `init-github` sets it                                                                                                                |
| `protect`                       | `false`                              | `true` for real data: [nothing important can be deleted](infrastructure.md#what-must-never-be-lost), and `http://localhost:3000` may no longer use the API. Needs `alertEmail`. On a stack that exists, [deploy it alone](runbook.md#a-deployment-fails) |
| `alertEmail`                    | none                                 | Where alarms, budget warnings and requests for access go. Set it with `--secret`; AWS sends a mail that you have to [confirm](#confirm-the-address-for-alarms)                                                                                           |
| `maxAccounts`                   | none: everybody can sign up          | [How many accounts there may be](#only-people-you-know), at least 1. New ones then need an invitation or your permission. Needs `alertEmail`                                                                                                             |
| `monthlyBudgetUsd`              | `10`                                 | Limit for the budget warning                                                                                                                                                                                                                             |
| `emailIdentityArn`, `emailFrom` | none                                 | Send code emails through your own SES sender                                                                                                                                                                                                             |

The region is `aws:region`, `eu-central-1` if you do not set it. It cannot be changed later without starting anew.

### Confirm the address for alarms

Do not open the link in the mail from AWS. It would work, but then every later mail has a link that ends the subscription without a sign-in, and some mail programs open links by themselves. Copy the link instead, take the text between `Token=` and `&Endpoint`, and confirm with your login soon after the deployment, because the token does not last long:

```bash
topic="$(uv run aws sns list-topics --output text \
  --query "Topics[?contains(TopicArn, ':fairbuddy-$STACK-alarms-')].TopicArn")"
uv run aws sns confirm-subscription --topic-arn "$topic" --token "<token>" --authenticate-on-unsubscribe true
```

From then on only somebody with a login for the AWS account can end it.

### Passkeys

A passkey works only on the domain that it was made for, and on names below it. On any other address the site offers none and only lists and removes those that the account has. For a site on GitHub Pages there is nothing to do: the domain is the host of `SITE_URL`. With [a domain of your own](#a-domain-of-your-own) there is nothing to do either. The address of CloudFront is known only after the first deployment, so name it then:

```bash
PASSKEY_DOMAIN=d111111abcdef8.cloudfront.net HOST_SITE=true ./buddy.sh pulumi deploy
./buddy.sh pulumi publish-site
```

`PASSKEY_DOMAIN` is a host name without `https://` and without a path. Like `HOST_SITE`, it is also written to the settings file of the stack.

Choose the final address before people add passkeys. After a change [everybody has to add theirs again](runbook.md#the-address-of-the-site-changes). With a domain of your own, `example.com` also covers `money.example.com`.

### Only people you know

```bash
cd infrastructure
pulumi config set fairbuddy:maxAccounts 100 --stack "$STACK"
```

Then deploy, and publish the site again if it is older than this setting. From now on:

- Whoever opens a valid invitation of a group can create an account at once.
- Everybody else can ask for access. You get an email with a link, and tap **Allow** there, or do nothing. Whoever you let in gets an email with a start password, which works for 30 days.
- Every account counts, invited or not. When there are as many as you allow, nobody new gets in, not even with an invitation. You get an email when 80 % are reached.
- Accounts that exist are not touched, even if there are more than that.
- Without an account the app works as before.

You need to have [confirmed the address](#confirm-the-address-for-alarms) in `alertEmail`; without that no request reaches you. The number is [not exact](infrastructure.md#the-gate). Take the setting out to open the site again.

If [GitHub deploys](#after-every-merge), run `init-github` before you merge this setting: the Lambdas need more rights than before, and until they have them nobody can sign up. The [smoke test](#6-check) notices it if you forget.

### More than 50 new accounts a day

Cognito's built-in sender is limited to 50 emails a day for the whole AWS account; a new day begins at 9:00 UTC. Each of these takes one:

- a sign-up, and each new code for it
- a start password, when you let somebody in
- "Forgot password", and a new email address for an account

Your own mails, with alarms and requests for access, do not count: another service sends them.

**When everybody can sign up**, a stranger can use up the 50, and then nobody gets a code until the next day. For a few friends that is fine.

**With [`maxAccounts`](#only-people-you-know)** strangers cannot do that with invented addresses: without an invitation Cognito refuses them before it sends anything, and asking for access sends mails only to you, at most 20 a day. So 50 a day are enough for 100 people, unless you invite most of them on the same day. Whoever knows the addresses of some accounts can still use up the 50 with "Forgot password", which takes 5 to 20 requests per person and hour. Then nobody gets a code until 9:00 UTC, but signing in and requests to you still work.

If you need more, use SES:

1. Verify a domain or an address in SES, in the region of the stack.
1. Ask AWS to move the account out of the SES sandbox; before that, mail goes only to verified addresses.
1. Set both settings and deploy:

```bash
cd infrastructure
pulumi config set fairbuddy:emailIdentityArn arn:aws:ses:eu-central-1:111122223333:identity/example.com --stack "$STACK"
pulumi config set fairbuddy:emailFrom 'FairBuddy <no-reply@example.com>' --stack "$STACK"
```

### More than 10 requests at the same time

A new AWS account may run only a few Lambdas at once, often 10 instead of 1,000. In a test, 79 of 150 requests sent together got the answer 503. The site repeats them by itself: it reads up to three times, and sends expenses again until they arrive, with at most 30 seconds in between. So nothing is lost, but it feels slow. The alarm `throttles` goes off.

```bash
uv run aws lambda get-account-settings --query AccountLimit.ConcurrentExecutions
uv run aws service-quotas request-service-quota-increase --service-code lambda \
  --quota-code L-B99A9384 --desired-value 1000
```

The first command shows the limit, the second asks for more, in the region of the stack. The answer can take a few days. AWS also raises the limit by itself when an account is used for a while.

## From GitHub

### After every merge

The workflow **Go live** runs when everything on `main` is green. It deploys, publishes the site and [checks both](#6-check). GitHub stores no key for AWS: it trusts the `main` branch of your repository, by OpenID Connect, and hands out a key that works for one hour.

To repeat a deployment that failed, open the run of **CI** on `main` and choose **Re-run failed jobs**. After a change of a variable, run the job `go-live / deploy` there again. An older run does nothing once the deployment of a newer one has begun.

**Whoever can change `main` can then change the app, and the app works with everything that people have entered.** So protect the branch first, with `./buddy.sh repo ruleset <owner>/FairBuddy` ([what it does](releasing.md#rules-for-main)).

The stack must exist and [host the site itself](#an-address-of-its-own). Set it up once, with your own login and the current passphrase. You also need `gh`, signed in to GitHub:

```bash
export STACK=home
GITHUB_REPOSITORY=<owner>/FairBuddy ./buddy.sh pulumi init-github
./buddy.sh pulumi go-live
```

The first command creates the trust and a role with [the rights to deploy this stack](../infrastructure/github/deploy.json). It also replaces the passphrase by [a random one](#the-random-passphrase). If something interrupts it, run it again; until then, commit nothing. The second command deploys as GitHub will do later; put `NEXT_PUBLIC_LEGAL_URL` before it if you have a legal notice.

Then commit `infrastructure/Pulumi.<stack>.yaml`, and set these variables of the repository. The first command prints the values:

| Variable       |                                                         |
| -------------- | ------------------------------------------------------- |
| `DEPLOY_ROLE`  | The role; without it nothing goes live by itself        |
| `DEPLOY_STACK` | The stack                                               |
| `DEPLOY_STATE` | Only if the state is not in the bucket of `Pulumi.yaml` |
| `LEGAL_URL`    | As above, if you have a legal notice                    |

With a [domain at Cloudflare](#a-domain-of-your-own) there is one secret, too: `CLOUDFLARE_DNS`.

GitHub may change the settings of the table and of the user pool, and which sites may use the bucket for pictures. It can neither read what is in the three nor delete them; with `protect` set to `true` AWS refuses the latter to everybody.

- **A right is missing** for anything else, such as how long the bucket keeps old versions, or a new kind of resource: add it to [deploy.json](../infrastructure/github/deploy.json) in the same change, and run `init-github` before you merge. GitHub cannot give itself rights.
- **The Lambdas need a new right:** [boundary.json](../infrastructure/github/boundary.json) says what they may do at most, and only `init-github` puts it into force. Run it before you merge, too.
- Run `init-github` again, too, when the user pool, the API or the distribution was made anew.
- **By hand, with your own login,** you only create the stack, remove it, or replace one of the three.

### The random passphrase

Only AWS keeps it, in the Parameter Store. `go-live` reads it there. For all other commands:

```bash
export PULUMI_CONFIG_PASSPHRASE="$(uv run aws ssm get-parameter --name "/fairbuddy/$STACK/passphrase" \
  --with-decryption --query Parameter.Value --output text)"
```

## Several stacks

Repeat steps 3 to 6 with another `STACK`. Each stack has its own table, accounts, pictures and address. What they share is the account: its 50 emails a day, its Lambda concurrency and its bill. The budget of each stack counts the costs of the whole account.

`pulumi stack ls` in `infrastructure` lists them.

## Create an account by hand

For a test, or when no email arrives:

```bash
cd infrastructure
pool="$(pulumi stack output user_pool_id --stack "$STACK")"
uv run aws cognito-idp admin-create-user --user-pool-id "$pool" --username ada@example.com \
  --user-attributes Name=email,Value=ada@example.com Name=email_verified,Value=true \
  --message-action SUPPRESS
uv run aws cognito-idp admin-set-user-password --user-pool-id "$pool" --username ada@example.com \
  --password 'at least 12 characters' --permanent
```

Then sign in on the site. The profile is made at the first visit. This also works when [`maxAccounts`](#only-people-you-know) is reached, and the account counts, too.

## Update

```bash
git pull
./buddy.sh pulumi deploy
./buddy.sh pulumi publish-site    # only if the stack hosts the site
```

Deploy the stack before the site, so that a new site never meets an old API. A site on GitHub Pages may need a new variable: `./buddy.sh pulumi publish-outputs` prints all of them, and the site is built again by the workflow **Deploy Pages**.

After `init-github`, `./buddy.sh pulumi go-live` does all of it, with [its passphrase](#the-random-passphrase).

## Remove

```bash
./buddy.sh pulumi destroy
```

deletes the stack with all accounts, groups and pictures. A protected stack refuses; the [runbook](runbook.md#destroy-a-protected-stack) says how to go on.

If GitHub deployed it, delete the variable `DEPLOY_ROLE` first. With a domain at Cloudflare set `CLOUDFLARE_API_TOKEN`. The role `github-fairbuddy-<stack>`, the policy `fairbuddy-<stack>-boundary` and the parameter with the passphrase stay in AWS until you delete them.

### Create it again

It starts empty: new accounts, new passkeys, a new address at CloudFront. A domain stays the same.

1. Keep the policy and the parameter if the stack may come back. If they are gone, take the lines `boundary` and `encryptionsalt` out of `infrastructure/Pulumi.<stack>.yaml` and [choose a passphrase](#3-choose-a-name-and-a-passphrase).
1. Set `protect` to `true` again.
1. Give the passphrase, with a domain at Cloudflare also `CLOUDFLARE_API_TOKEN`, and run `./buddy.sh pulumi deploy`.
1. If GitHub shall deploy, go on as [after every merge](#after-every-merge): `init-github`, `go-live`, commit the settings, set `DEPLOY_ROLE`.
