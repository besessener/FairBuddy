# Runbook

Set these once per terminal. All commands run in the main folder of the repository.

```bash
export STACK=dev AWS_PROFILE=fairbuddy AWS_DEFAULT_REGION=eu-central-1
export PULUMI_BACKEND_URL=s3://fairbuddy-pulumi-state
lambda="$(uv run aws lambda list-functions --output text \
  --query "Functions[?starts_with(FunctionName, 'fairbuddy-$STACK-lambda')].FunctionName")"
notify="$(uv run aws lambda list-functions --output text \
  --query "Functions[?starts_with(FunctionName, 'fairbuddy-$STACK-notify')].FunctionName")"
```

Read the log of the last hour, errors only:

```bash
uv run aws logs filter-log-events --log-group-name "/aws/lambda/fairbuddy-$STACK-api" \
  --start-time "$(($(date +%s) - 3600))000" --filter-pattern ERROR --query "events[].message" --output text
```

The log of the push messages ends in `-notify` instead of `-api`, that of the [gate](infrastructure.md#the-gate) in `-gate`.

The first log has the pattern of the route, never ids of invitations, tokens or bank details. Another one, `/aws/vendedlogs/fairbuddy-$STACK-access`, has one line per request with the account.

## Alarms

They arrive by mail when `fairbuddy:alertEmail` is set. A second mail says that it is over, after a quiet hour. If it starts again within that hour, no new mail comes.

| Alarm           | Meaning                                                                                                                                     | Do                                                                                                                                                                                                                                                                                                                                                |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `errors`        | The Lambda of the API failed or took longer than 10 seconds                                                                                 | Read the log. If it began with a deployment, [go back](#go-back-to-an-earlier-version)                                                                                                                                                                                                                                                            |
| `notify-errors` | The Lambda for push messages failed before it sent anything. It tries twice more; what is then lost, people still see in the activity       | See [No push messages arrive](#no-push-messages-arrive)                                                                                                                                                                                                                                                                                           |
| `throttles`     | More requests at once than the account allows; a new account has a low limit                                                                | [Ask AWS for more](deployment.md#more-than-10-requests-at-the-same-time). Is it an attack? See `4xx`                                                                                                                                                                                                                                              |
| `gate-errors`   | Somebody wanted to sign up, and the gate failed instead of deciding. Whom it refuses on purpose does not count                              | See [Nobody can sign up](#nobody-can-sign-up-although-they-are-invited)                                                                                                                                                                                                                                                                           |
| `gate-requests` | 500 or more tries to sign up in five minutes                                                                                                | Somebody tries invitations or fills the site with invented addresses. The gate refuses whoever has no valid invitation, and [it costs little](costs.md#the-worst-day). If the [log](#nobody-can-sign-up-although-they-are-invited) shows few refusals, they have an invitation: its owner can reset it. See [The site is full](#the-site-is-full) |
| `5xx`           | Five or more server errors in five minutes                                                                                                  | Read the log, and look at the [AWS status page](https://health.aws.amazon.com). 503 without errors in the log: the table or Lambda is at its limit, see `writes` and `throttles`                                                                                                                                                                  |
| `4xx`           | 500 or more refused requests in five minutes                                                                                                | Mostly 401: somebody tries tokens, or the site has the wrong client id. Mostly 429: the limits do their work                                                                                                                                                                                                                                      |
| `requests`      | 5,000 requests in five minutes, a third of what the API lets through                                                                        | [Find the account](#find-and-lock-out-an-account). If none sends that many, many people are there at once, and all is well                                                                                                                                                                                                                        |
| `writes`        | 60,000 write units in five minutes, a fifth of [what the table takes](costs.md#the-worst-day). A whole day like that costs about 26 dollars | [Find the account](#find-and-lock-out-an-account). Somebody who restores a very large backup can cause it once, too                                                                                                                                                                                                                               |
| `balance-drift` | The balances of a group do not add up to 0                                                                                                  | [Work out the balances again](#work-out-the-balances-of-a-group-again), and look for the cause: this must never happen                                                                                                                                                                                                                            |
| Budget          | 80 % of the monthly amount is spent, or 100 % is expected                                                                                   | Open the Cost Explorer. [Costs](costs.md) says what is normal                                                                                                                                                                                                                                                                                     |

## Stop everything

This stops all requests and jobs at once and deletes nothing. The site keeps showing what people have on their devices, and holds back new expenses until the API answers again.

```bash
uv run aws lambda put-function-concurrency --function-name "$lambda" --reserved-concurrent-executions 0
```

Start again:

```bash
uv run aws lambda delete-function-concurrency --function-name "$lambda"
```

To stop only the push messages, do the same with `"$notify"`. Messages that are more than an hour old by the time it starts again are not sent any more.

## Find and lock out an account

Who sent the most requests in the last hour?

```bash
query="$(uv run aws logs start-query --log-group-name "/aws/vendedlogs/fairbuddy-$STACK-access" \
  --start-time "$(($(date +%s) - 3600))" --end-time "$(date +%s)" --query queryId --output text \
  --query-string 'stats count(*) as requests by account | sort requests desc | limit 10')"
sleep 5
uv run aws logs get-query-results --query-id "$query" --query "results[*][?field!='@ptr'].value" --output table
```

An account of `-` means requests without a valid token, previews of invitations, and requests for access. Those cannot be locked out one by one; the limits per second hold them back.

Lock the account out:

```bash
pool="$(cd infrastructure && pulumi stack output user_pool_id --stack "$STACK")"
uv run aws cognito-idp admin-disable-user --user-pool-id "$pool" --username "<account>"
```

It can no longer sign in or refresh. The access token that it already has works for up to 30 minutes, because API Gateway does not ask Cognito. If you cannot wait, [stop everything](#stop-everything) for that long.

Its devices still get push messages about its groups. Remove them, and refuse new ones from the sessions there are:

```bash
account="<account>"
table="$(cd infrastructure && pulumi stack output table_name --stack "$STACK")"
uv run aws dynamodb put-item --table-name "$table" --item "$(jq -n --arg pk "PUSH#$account" --argjson now "$(date +%s)" \
  '{pk: {S: $pk}, sk: {S: "SINCE"}, until: {N: "\($now + 7776000)"}, data: {S: "{\"since\":\($now)}"}}')"
for device in $(uv run aws dynamodb query --table-name "$table" --key-condition-expression "pk = :pk" \
  --expression-attribute-values "{\":pk\": {\"S\": \"PUSH#$account\"}}" \
  --query "Items[?sk.S != 'SINCE'].sk.S" --output text); do
  uv run aws dynamodb delete-item --table-name "$table" \
    --key "{\"pk\": {\"S\": \"PUSH#$account\"}, \"sk\": {\"S\": \"$device\"}}"
done
```

`admin-enable-user` lets the person in again. Nothing else of their data is deleted.

## No code mails arrive

People see "We cannot send the email right now" when they sign up or reset a password, and you see something similar after **Allow**. That request stays, so tap again the next day. Without SES, Cognito sends at most 50 emails a day for the whole AWS account, and today's are used up. The next day begins at 9:00 UTC.

- For one person who cannot wait, [create the account by hand](deployment.md#create-an-account-by-hand).
- If strangers did it, [limit the accounts](deployment.md#only-people-you-know): then nobody without an invitation can sign up with invented addresses.
- With that limit it can still happen that somebody asks for "Forgot password" again and again with the address of an account. Until 9:00 UTC nobody gets a code, but signing in and requests for access still work. If it goes on, set up SES.
- For good, [set up SES](deployment.md#more-than-50-new-accounts-a-day).

If only one person gets no mail, it is usually in their spam folder, or the address is wrong.

## Somebody lost the start password

Whoever you have let in gets a start password by email, which works for 30 days. If it is lost or too old, they ask for access again, and your **Allow** sends a new one. When the site is full, nobody can ask; then they write to you, and you send a new one by hand. "Forgot password" does not work before the first sign-in. By hand:

```bash
pool="$(cd infrastructure && pulumi stack output user_pool_id --stack "$STACK")"
uv run aws cognito-idp admin-create-user --user-pool-id "$pool" --username ada@example.com \
  --message-action RESEND --desired-delivery-mediums EMAIL
```

`UnsupportedUserStateException` means that the person has a password of their own: "Forgot password" helps. `UserNotFoundException`: there is no account.

## Nobody can sign up, although they are invited

This is about a stack with [`maxAccounts`](deployment.md#only-people-you-know). The alarm `gate-errors` goes off when the [gate](infrastructure.md#the-gate) fails instead of deciding. Everybody who has an account can go on.

```bash
uv run aws logs filter-log-events --log-group-name "/aws/lambda/fairbuddy-$STACK-gate" \
  --start-time "$(($(date +%s) - 3600))000" --query "events[].message" --output text
```

| Line                                                  | Meaning                                                                                                   | Do                                                                                                                                     |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `ACCESS_INVITE`                                       | No invitation, or one that has expired or was reset                                                       | All is well. Somebody in the group sends the current link                                                                              |
| `ACCESS_FULL`                                         | As many accounts as you allow                                                                             | See [The site is full](#the-site-is-full)                                                                                              |
| `ACCESS_FAILED`, `AccessDeniedException`              | The role may not do what the code wants. After a deployment by GitHub the boundary is probably an old one | [Run `init-github` again](deployment.md#after-every-merge); nothing has to be deployed after that                                      |
| `ACCESS_FAILED` with something else, `Task timed out` | Cognito or the table did not answer in time                                                               | Look at the [AWS status page](https://health.aws.amazon.com). If it began with a deployment, [go back](#go-back-to-an-earlier-version) |
| Nothing at all                                        | Cognito cannot ask the gate                                                                               | Deploy again                                                                                                                           |

For one person who cannot wait, [create the account by hand](deployment.md#create-an-account-by-hand). To let everybody in, take `maxAccounts` out of the settings and deploy.

## No requests for access arrive

People see that their request was sent, but you get no mail.

1. Look into your spam folder.

1. Has the address been confirmed? Each mail of this kind ends with a link that unsubscribes, and some mail programs open it by themselves. Then no alarm arrives either.

    ```bash
    topic="$(uv run aws sns list-topics --output text \
      --query "Topics[?contains(TopicArn, ':fairbuddy-$STACK-alarms-')].TopicArn")"
    uv run aws sns list-subscriptions-by-topic --topic-arn "$topic" --query "Subscriptions[].SubscriptionArn"
    ```

    It should name a subscription. `PendingConfirmation` waits for you to confirm it. If there is none, or it says `Deleted`, deploy again: Pulumi makes a new one, and AWS sends a new mail. Do not open the link in it, because a subscription that was confirmed like that can be ended by any mail program again. Copy the link, take the text between `Token=` and `&Endpoint`, and run this soon after the deployment:

    ```bash
    uv run aws sns confirm-subscription --topic-arn "$topic" --token "<token>" --authenticate-on-unsubscribe true
    ```

    To see how a subscription was confirmed, put its ARN from above into this:

    ```bash
    uv run aws sns get-subscription-attributes --subscription-arn "<arn>" \
      --query "Attributes.ConfirmationWasAuthenticated"
    ```

    It should say `"true"`. If not, end it with `uv run aws sns unsubscribe --subscription-arn "<arn>"`, deploy again and confirm the new one as above.

1. Did the same person ask before? Until you allow it, and for 30 days at most, a second request sends no second mail. [Create the account by hand](deployment.md#create-an-account-by-hand); the request ends by itself.

1. Have 20 people asked today? More are not passed on, and they see that they should try again tomorrow. The next day begins at midnight UTC.

## The site is full

You get a mail when 80 % of [`maxAccounts`](deployment.md#only-people-you-know) are reached, at most once a week. Either allow more: set a higher number and deploy. Or make room. These accounts were never used:

```bash
pool="$(cd infrastructure && pulumi stack output user_pool_id --stack "$STACK")"
for state in UNCONFIRMED FORCE_CHANGE_PASSWORD; do
  uv run aws cognito-idp list-users --user-pool-id "$pool" --filter "cognito:user_status = \"$state\"" \
    --query "Users[].[Username, UserStatus, UserCreateDate]" --output text
done
```

`UNCONFIRMED` signed up and never entered the code. `FORCE_CHANGE_PASSWORD` was let in and never used the start password. Those that are more than 30 days old can go. Be sure of the name: this deletes any account at once.

```bash
uv run aws cognito-idp admin-delete-user --user-pool-id "$pool" --username "<username>"
```

Cognito only estimates the number, so it can take a while until somebody new gets in.

## No push messages arrive

**For one person:** in Settings, is "On this device" on? Is the group muted or archived? Has the person opened it once? Does the phone allow notifications for the browser, and is it not in "Do not disturb"? Turning the switch off and on again makes a new connection. Only changes of somebody else to one's own balance are told, up to half a minute later.

**For everybody:** look into the log of the push messages.

```bash
uv run aws logs filter-log-events --log-group-name "/aws/lambda/fairbuddy-$STACK-notify" \
  --start-time "$(($(date +%s) - 3600))000" --filter-pattern '?push_failed ?push_dropped ?ERROR' \
  --query "events[].message" --output text
```

| Line                                             | Meaning                                                                              | Do                                                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `push_failed` with status 400, 401 or 403        | The push service does not accept our key, or the browser subscribed with another one | `./buddy.sh pulumi smoke` compares the site with the stack. If they differ, [tell the site](deployment.md#5-tell-the-site)      |
| `push_failed` with 429, 5xx or a timeout         | The push service is busy or down                                                     | Wait. What was lost is in the activity                                                                                          |
| `push_dropped`                                   | Too many messages for one run of 20 seconds, or a push service that does not answer  | Normal once in a while. If it goes on without `push_failed`, [find the account](#find-and-lock-out-an-account) that causes them |
| `AccessDeniedException`                          | The role may not do what the code wants                                              | Go back to the version before                                                                                                   |
| `push_host_refused`, in the log ending in `-api` | A browser with a push service that we do not know                                    | If the maker documents this address, add it in `domain/push.py`                                                                 |
| None, and the Lambda never runs                  | The connection to the stream is off                                                  | `uv run aws lambda list-event-source-mappings --function-name "$notify"` should say `Enabled`. Deploy again                     |

## Change the key of the push messages

Do this when somebody may have seen the private key, or when the table [was restored](#restore-the-table). Until people open the site the next time, they get no messages.

1. Deploy once, so that nothing else is waiting and the settings of the stack are on your machine: `./buddy.sh pulumi deploy`.

1. Make a new pair. The second command is only needed with `protect: true`, and the deployment protects the new pair again.

    ```bash
    cd infrastructure
    key="$(pulumi stack export --stack "$STACK" |
      jq -r '.deployment.resources[] | select(.type == "tls:index/privateKey:PrivateKey") | .urn')"
    pulumi state unprotect "$key" --stack "$STACK"
    pulumi up --stack "$STACK" --replace "$key"
    cd ..
    ```

    The preview must show a replacement of the key and an update of both Lambdas, and nothing else.

1. At once, [tell the site](deployment.md#5-tell-the-site) the new `PUSH_KEY`, or run `./buddy.sh pulumi publish-site`.

Each browser notices the new key when the site is opened, and subscribes again by itself. The old devices are deleted with the next message.

## Somebody lost a device or cannot sign in

People can help themselves, without you:

1. Sign in with email and password on another device. "Forgot password" sends a code to the email address.
1. In Settings, remove the passkeys of the lost device, then choose "Sign out everywhere". In this order: a passkey that is still there signs in again. This also ends the push messages on the lost device.
1. Add a passkey on the new device.

A passkey on a lost device opens only with the face, the finger or the code of its owner. Passkeys that Apple, Google or a password manager keeps are on the new device again after signing in there.

If the person cannot reach the email address either, be sure who is asking. Then set a new password with [`admin-set-user-password`](deployment.md#create-an-account-by-hand), and the person goes on with step 2. Cognito has no command with which you could list or remove passkeys of others. If somebody else might have added one, [lock the account](#find-and-lock-out-an-account) until the person is there.

## The address of the site changes

Passkeys belong to the domain in `fairbuddy:passkeyDomain`. After a move to another one the old ones do not work any more, and nothing can take them along.

1. Tell people before: they need their password once, or "Forgot password".
1. Set the new `SITE_URL` and `PASSKEY_DOMAIN`, or [`domain`](deployment.md#a-domain-of-your-own), deploy, and [tell the site](deployment.md#5-tell-the-site).
1. Everybody signs in with the password and adds a passkey again. Old ones that Settings still lists can be removed.

If only the name below the same domain changes, for example from `app.example.com` to `money.example.com`, and `passkeyDomain` is `example.com`, all passkeys go on working.

## Go back to an earlier version

If [GitHub deploys](deployment.md#after-every-merge), revert the change on `main`. That takes as long as CI. If it is urgent, do the following, and revert it on `main` afterwards; until then every merge brings the fault back.

```bash
git switch --detach v1.2.3
./buddy.sh pulumi deploy
```

If that version has no push messages yet, and this one has, Pulumi wants to delete their key. With `protect: true` it refuses until you take the protection off, as in step 2 of [Change the key](#change-the-key-of-the-push-messages), only without `pulumi up`. When you go forward again, the stack has a new key: [tell the site](deployment.md#5-tell-the-site).

If that version has no [domain](deployment.md#a-domain-of-your-own) yet, and this one has one at Cloudflare, do not revert everything at once: the older workflow has no key for Cloudflare and cannot remove the DNS entries. First merge a change that only takes `domain` and `cloudflareZone` out of `Pulumi.<stack>.yaml` and sets `passkeyDomain` again. Once that is live, revert the rest, but keep `protect: true`. By hand, set `CLOUDFLARE_API_TOKEN` first.

If that version has no `freePlan` yet, and this one is on the plan, cancel it first. That takes effect at once, and CloudFront lets go of the firewall only then:

```bash
export AWS_DEFAULT_REGION=us-east-1
uv run aws pricing-plan-manager list-subscriptions
uv run aws pricing-plan-manager get-subscription --arn "<arn>"
uv run aws pricing-plan-manager cancel-subscription --arn "<arn>" --if-match "<etag>"
```

The same goes for taking `freePlan` out of the settings.

If that version still has a headers policy of its own at CloudFront, GitHub may not make it: deploy it once with your own login, run its `init-github`, and only then revert on `main`.

The site: start the workflow **Deploy Pages** for that tag, or run `./buddy.sh pulumi publish-site`. If the user pool, the table or the bucket shows `replace` in the preview, say no.

## Bring back deleted entries and groups

For 30 days nobody needs you: an entry comes back from the activity of the group, a group from Settings of its owner. After that, only [restoring the table](#restore-the-table) helps.

## Work out the balances of a group again

The id of the group is in the log line `balance_drift`.

```bash
uv run aws lambda invoke --function-name "$lambda" --cli-binary-format raw-in-base64-out \
  --payload '{"job": "rebuild", "groupId": "01JGGR0VP00000000000000001"}' /dev/stdout
```

It adds up all entries of the group and writes the result only if nobody changed the group in the meantime. Repeat it if somebody did.

## Restore the table

Point-in-time recovery makes a **new** table with the state of any second in the last 35 days. The stack then has to use that one.

1. [Stop everything](#stop-everything), so that no change gets lost in the old table.

1. Restore. For the latest state use `--use-latest-restorable-time` instead of the time.

    ```bash
    old="$(cd infrastructure && pulumi stack output table_name --stack "$STACK")"
    new="fairbuddy-$STACK-restored-$(date +%Y%m%d)"
    uv run aws dynamodb restore-table-to-point-in-time --source-table-name "$old" \
      --target-table-name "$new" --restore-date-time 2026-06-15T18:00:00Z
    uv run aws dynamodb wait table-exists --table-name "$new"
    # Only with protect: true. AWS refuses it together with the other changes that follow.
    uv run aws dynamodb update-table --table-name "$new" --deletion-protection-enabled
    ```

1. Give the new table to the stack. Only the record of the table itself changes; Pulumi then corrects the Lambdas, their permissions and the stream.

    ```bash
    cd infrastructure
    pulumi stack export --stack "$STACK" --file before.json
    jq --arg old "$old" --arg new "$new" \
      '(.deployment.resources[] | select(.type == "aws:dynamodb/table:Table")) |= (tostring | gsub($old; $new) | fromjson)' \
      before.json > after.json
    pulumi stack import --stack "$STACK" --file after.json
    pulumi refresh --stack "$STACK" \
      --target "$(jq -r '.deployment.resources[] | select(.type == "aws:dynamodb/table:Table") | .urn' after.json)"
    cd ..
    ./buddy.sh pulumi deploy
    ```

    The preview must show an update of the table, all Lambdas and their policies. A restored table has no stream and removes nothing by itself, so both are turned on again. The new stream has another address: the `EventSourceMapping` is the only `replace` that is allowed, because it holds no data. If something is wrong, import `before.json` again.

1. Start everything again and look at a group.

1. [Change the key of the push messages](#change-the-key-of-the-push-messages). The table knows the devices of back then: some have signed out since, others are missing. With a new key all of them register again.

1. Delete `before.json` and `after.json`. Keep the old table until you are sure, then switch off its deletion protection and delete it.

To bring back a single group, only do step 2. [Stop the push messages](#stop-everything), or everybody in the group is told about old changes as if they were new. Then copy the items whose `pk` is `GROUP#<id>` from the new table to the old one, and [work out its balances](#work-out-the-balances-of-a-group-again). Start the push messages again after an hour.

## Bring back a picture

A deleted or replaced picture of a receipt or a group stays as an old version for 30 days. The photo of a person stays for one, in `images/face-<hash>/`.

```bash
bucket="$(uv run aws s3api list-buckets --output text \
  --query "Buckets[?starts_with(Name, 'fairbuddy-$STACK-images-')].Name")"
uv run aws s3api list-object-versions --bucket "$bucket" --prefix "images/<group id>/"
```

Deleting the delete marker brings the picture back:

```bash
uv run aws s3api delete-object --bucket "$bucket" --key "images/<group id>/<image id>.jpg" --version-id "<id of the marker>"
```

## The user pool is gone

This is the one thing that cannot be restored: Cognito has no backup. With `protect: true` neither Pulumi nor the AWS console deletes it. If it happens anyway, everybody has to sign up again and gets a new user id. The groups are still in the table, but their spots belong to the old ids. Set `user` of a spot to null in the header of the group; then its owner can take it over with an invitation.

`uv run aws cognito-idp list-users --user-pool-id <id>` saves a list of addresses and ids. Passwords cannot be exported. The list is personal data: store it encrypted.

## Destroy a protected stack

Make sure that nobody needs the data. Then take the protection away first:

```bash
cd infrastructure
pulumi config set fairbuddy:protect false --stack "$STACK"
cd ..
./buddy.sh pulumi deploy
./buddy.sh pulumi destroy
```

If GitHub deploys, delete the variable `DEPLOY_ROLE` first, and do not commit `protect: false`: it would stay for the next stack. A domain at Cloudflare needs `CLOUDFLARE_API_TOKEN`.

A table that you replaced after a restore stays: it is no longer part of the stack.

## A deployment fails

| Message                                                                     | Do                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `the stack is currently locked`                                             | Another deployment is running. If none is: `pulumi cancel --stack "$STACK"` in `infrastructure`                                                                                                                                                                                                             |
| `AccessDenied` in the workflow **Go live**                                  | The role lacks a right. Add it to `infrastructure/github/deploy.json` if it is missing there, [run `init-github` again](deployment.md#after-every-merge) and repeat the job                                                                                                                                 |
| `unexpected state 'FAILED'` or `'VALIDATION_TIMED_OUT'`                     | AWS has given up on the certificate. Correct the DNS entry (or the CAA entry that forbids Amazon), and make Pulumi ask for a new one: `pulumi state taint 'urn:pulumi:<stack>::fairbuddy::aws:acm/certificate:Certificate::fairbuddy-<stack>-site' --stack "$STACK"` in `infrastructure`. Then deploy again |
| `the stack is currently locked`                                             | A deployment was stopped hard. If none is running, `pulumi cancel --stack "$STACK"` in `infrastructure`                                                                                                                                                                                                     |
| `incorrect passphrase`                                                      | The passphrase does not fit the stack; see [Deployment](deployment.md#3-choose-a-name-and-a-passphrase), or [the random one](deployment.md#the-random-passphrase)                                                                                                                                           |
| `ResourceAlreadyExistsException` for a log group                            | A log group of an earlier stack with the same name is left. Delete `/aws/lambda/fairbuddy-<stack>-api`, `/aws/lambda/fairbuddy-<stack>-notify`, `/aws/lambda/fairbuddy-<stack>-gate` or `/aws/vendedlogs/fairbuddy-<stack>-access`                                                                          |
| `AccessDenied` for `CreateEventSourceMapping` or `UpdateTimeToLive`         | The account that deploys lacks [rights](deployment.md#with-aws)                                                                                                                                                                                                                                             |
| `DeletionProtection modification must be the only operation in the request` | AWS turns the protection of a table on or off only by itself. Deploy with `protect` as it was, then change it and deploy again                                                                                                                                                                              |
| `cannot be deleted because it is protected`                                 | Pulumi wants to replace something that holds data. Stop and find out why. Only the key of the push messages may go, see [earlier versions](#go-back-to-an-earlier-version)                                                                                                                                  |
| `Your account must be verified` for CloudFront                              | Write to AWS support, and deploy without `HOST_SITE` until they answer                                                                                                                                                                                                                                      |
| An error for `aws:pricingplanmanager`                                       | The site works, but the firewall now costs about 20 cents a day. If the message names something that can be put right, do so and repeat the deployment. Otherwise take `fairbuddy:freePlan` out of `Pulumi.<stack>.yaml` and deploy                                                                         |

## After the first deployment

Some things can only be seen on real AWS. Check them once, and again after larger changes to sign-in or infrastructure.

1. Sign up on the site. The browser console shows no CORS error from Cognito, and a wrong password gives a readable message.

1. The API accepts the access token and answers 403 to the ID token.

1. A preflight gets a 2xx answer although there is no `OPTIONS` route, and 401 and 429 carry CORS headers. `./buddy.sh test load` checks the first part.

1. With `maxAccounts`, which only real Cognito can show:

    - An existing account signs in, resets its password and uses its passkey as before.
    - Without an invitation the site offers to ask for access, and the mail reaches you. Opening its link changes nothing, **Allow** does.
    - The mail with the start password names the email address, not a long id, and its link leads to this site. The password is readable, also with characters such as `<` or `&`: the mail is HTML. The start password works once and leads to choosing one's own.
    - With an invitation somebody new signs up at once. The log ending in `-gate` has no `AccessDeniedException`.

1. Refreshing gives a new refresh token, and the old one fails after 30 seconds. "Forgot password" works for a confirmed, an unconfirmed and an unknown address.

1. Add a passkey in Settings, sign out, sign in with it, and remove it. If Settings has no "Add passkey", the [domain](deployment.md#passkeys) does not fit the address of the site.

1. A photo can be attached. The upload form refuses 2 MB, a wrong type, an expired form and a changed key. Attaching an id that was never uploaded answers `image_missing`, not 500.

1. A second deployment right after the first one shows no changes, above all none for the user pool.

1. The code mail arrives and is readable in both languages.

1. `Init Duration` in the log is below one second. If not, add botocore to the package, so that its compiled files are included.

1. Turn on notifications on an Android phone, and on an iPhone from the home screen. When somebody else adds an expense, a message arrives within a minute, and a tap opens the entry: with the app closed, with an open editor, and after a night. The log of `notify` has no `AccessDeniedException`.

1. How many Lambdas can push messages take at the same time? One for each shard of the stream that is open:

    ```bash
    table="$(cd infrastructure && pulumi stack output table_name --stack "$STACK")"
    stream="$(uv run aws dynamodb describe-table --table-name "$table" --query Table.LatestStreamArn --output text)"
    uv run aws dynamodbstreams describe-stream --stream-arn "$stream" \
      --query 'length(StreamDescription.Shards[?!SequenceNumberRange.EndingSequenceNumber])'
    ```

    If the account allows only 10 at once, [ask for more](deployment.md#more-than-10-requests-at-the-same-time).

1. Two banking apps read the bank QR code (cancel before you approve), and your own PayPal link opens with the right cents.

1. With `hostSite`: `/groups/` opens directly, an unknown address shows the 404 page with status 404, and the installed app starts offline. With `freePlan` the console of CloudFront names the plan. If several people at one place get the 404 page although their link is right, the firewall has stopped their address; that ends some minutes after the requests do.
