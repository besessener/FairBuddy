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

You need the tools of `./boot.sh`, an AWS account, and the right in it to create the [resources](infrastructure.md). For the access log of the API that includes `logs:CreateLogDelivery`, `logs:PutResourcePolicy` and [a few more](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-logging.html).

### 1. Log in

Use a profile or environment variables that the AWS tools understand, for example:

```bash
uv run aws configure sso --profile fairbuddy
export AWS_PROFILE=fairbuddy
```

### 2. Create the bucket for the state

Pulumi remembers in this bucket what it has created. Bucket names are unique in the whole world, so take one of your own. One bucket is enough for all your stacks.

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

It builds the Lambda, creates the stack if it does not exist, shows what will change and asks. A first deployment takes a few minutes.

### 5. Tell the site

```bash
./buddy.sh pulumi publish-outputs
```

prints five `gh variable set` commands. Run them in your fork, then start the workflow **Deploy Pages**.

| Repository variable   | Stack output          |
| --------------------- | --------------------- |
| `API_URL`             | `api_url`             |
| `AUTH_URL`            | `auth_url`            |
| `USER_POOL_CLIENT_ID` | `user_pool_client_id` |
| `IMAGES_URL`          | `images_url`          |
| `PASSKEY_DOMAIN`      | `passkey_domain`      |

They are addresses, not secrets. If a deployment replaces the API, the user pool client or the image bucket, set them again. `LEGAL_URL` is optional and comes from you: a page of yours that says who is responsible for the site. The site then links to it as "Legal notice". In Germany, for example, a public site usually needs one.

Without `PASSKEY_DOMAIN` nobody can add a passkey or sign in with one on this site; Settings still lists and removes those that an account has.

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
- A name of your own needs a certificate and a DNS entry, which this program does not create. For a GitHub Pages site you can set a [custom domain](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site) instead; then deploy again with the new `SITE_URL`.

Data on a device does not move from one address to another. Anyone who used FairBuddy without an account exports a backup in Settings at the old address and restores it at the new one.

## Settings

Set them with `pulumi config set fairbuddy:<name> <value> --stack "$STACK"` in the folder `infrastructure`, then deploy.

| Setting                         | Default                         | Meaning                                                                                                                                                    |
| ------------------------------- | ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `siteUrl`                       | `https://nobuddy.org/FairBuddy` | Where the site is; its origin may use the API. `SITE_URL` sets it                                                                                          |
| `hostSite`                      | `false`                         | Host the site with CloudFront. `HOST_SITE` sets it                                                                                                         |
| `passkeyDomain`                 | Host of `siteUrl`               | Where [passkeys](#passkeys) work. `PASSKEY_DOMAIN` sets it                                                                                                 |
| `boundary`                      | `false`                         | `true` limits every role of the stack, so that [GitHub can deploy it](#after-every-merge) and not give itself more. `init-github` sets it                  |
| `protect`                       | `false`                         | `true` for real data: [nothing important can be deleted](infrastructure.md#what-must-never-be-lost), and `http://localhost:3000` may no longer use the API |
| `alertEmail`                    | none                            | Where alarms and budget warnings go. Set it with `--secret`; AWS sends a mail that you have to confirm                                                     |
| `monthlyBudgetUsd`              | `10`                            | Limit for the budget warning                                                                                                                               |
| `emailIdentityArn`, `emailFrom` | none                            | Send code emails through your own SES sender                                                                                                               |

The region is `aws:region`, `eu-central-1` if you do not set it. It cannot be changed later without starting anew.

### Passkeys

A passkey works only on the domain that it was made for, and on names below it. On any other address the site offers none and only lists and removes those that the account has. For a site on GitHub Pages there is nothing to do: the domain is the host of `SITE_URL`. The address of CloudFront is known only after the first deployment, so name it then:

```bash
PASSKEY_DOMAIN=d111111abcdef8.cloudfront.net HOST_SITE=true ./buddy.sh pulumi deploy
./buddy.sh pulumi publish-site
```

`PASSKEY_DOMAIN` is a host name without `https://` and without a path. Like `HOST_SITE`, it is also written to the settings file of the stack.

Choose the final address before people add passkeys. After a change [everybody has to add theirs again](runbook.md#the-address-of-the-site-changes). With a domain of your own, `example.com` also covers `money.example.com`.

### More than 50 new accounts a day

Cognito's built-in sender is limited to 50 emails a day for the whole AWS account. Sign-up and "Forgot password" need no account, so a stranger can use them up, and then nobody gets a code until the next day. For a few friends that is fine. Before you make the address public, use SES:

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

The workflow **Go live** runs when everything on `main` is green. It deploys, publishes the site and [checks both](#6-check). GitHub stores no key for it: AWS trusts the `main` branch of your repository, by OpenID Connect, and hands out a key that works for one hour.

To repeat a deployment that failed, open the run of **CI** on `main` and choose **Re-run failed jobs**. After a change of a variable, run the job `go-live / deploy` there again. An older run does nothing once something newer is live.

**Whoever can change `main` can then change the app, and the app works with everything that people have entered.** So protect the branch first, with `./buddy.sh repo ruleset` ([what it does](releasing.md#rules-for-main)).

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

GitHub may only look at the settings of the table, the user pool and the bucket for pictures. **A change of their settings needs you**: run `./buddy.sh pulumi go-live` on your machine, before you merge it. The same goes for the first deployment of a new kind of resource. After a change in `infrastructure/github`, or when the user pool, the API or the distribution was made anew, run `init-github` again.

### The random passphrase

Only AWS keeps it, in the Parameter Store. `go-live` reads it there. For all other commands:

```bash
export PULUMI_CONFIG_PASSPHRASE="$(uv run aws ssm get-parameter --name "/fairbuddy/$STACK/passphrase" \
  --with-decryption --query Parameter.Value --output text)"
```

### By hand

The workflow **Stack** deploys, publishes the site or destroys, without anything on your machine. It uses the GitHub environment `ci`:

| Secret                                                             |                                                                                           |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION` | An access key for this purpose only                                                       |
| `PULUMI_CONFIG_PASSPHRASE`                                         | The passphrase of the stack, after `init-github` the [random one](#the-random-passphrase) |

| Variable                                               |                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------- |
| `PULUMI_BACKEND_URL`                                   | `s3://<your state bucket>`; it also turns on the integration test in CI |
| `SITE_URL`, `HOST_SITE`, `PASSKEY_DOMAIN`, `LEGAL_URL` | As above                                                                |

GitHub does not keep the settings file of a stack. Commit `infrastructure/Pulumi.<stack>.yaml`, or use only the settings that are variables. Otherwise the next run deploys without them: without `HOST_SITE`, for example, it removes the site. The summary of the run shows the outputs and the commands for the repository variables.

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

Then sign in on the site. The profile is made at the first visit.

## Update

```bash
git pull
./buddy.sh pulumi deploy
./buddy.sh pulumi publish-site    # only if the stack hosts the site
```

Deploy the stack before the site, so that a new site never meets an old API. After `init-github`, `./buddy.sh pulumi go-live` does all of it, with [its passphrase](#the-random-passphrase).

## Remove

```bash
./buddy.sh pulumi destroy
```

deletes the stack with all accounts, groups and pictures. A protected stack refuses; the [runbook](runbook.md#destroy-a-protected-stack) says how to go on.

If GitHub deployed it, delete the variable `DEPLOY_ROLE` first. The role `github-fairbuddy-<stack>`, the policy `fairbuddy-<stack>-boundary` and the parameter with the passphrase stay in AWS until you delete them.
