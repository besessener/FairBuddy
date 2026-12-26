# Runbook

Set these once per terminal. All commands run in the main folder of the repository.

```bash
export STACK=dev AWS_PROFILE=fairbuddy AWS_DEFAULT_REGION=eu-central-1
export PULUMI_BACKEND_URL=s3://fairbuddy-pulumi-state
lambda="$(uv run aws lambda list-functions --output text \
  --query "Functions[?starts_with(FunctionName, 'fairbuddy-$STACK-')].FunctionName")"
```

Read the log of the last hour, errors only:

```bash
uv run aws logs filter-log-events --log-group-name "/aws/lambda/fairbuddy-$STACK-api" \
  --start-time "$(($(date +%s) - 3600))000" --filter-pattern ERROR --query "events[].message" --output text
```

This log has the pattern of the route, never ids of invitations, tokens or bank details. A second one, `/aws/vendedlogs/fairbuddy-$STACK-access`, has one line per request with the account.

## Alarms

They arrive by mail when `fairbuddy:alertEmail` is set. A second mail says when it is over.

| Alarm           | Meaning                                                                                                                                     | Do                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `errors`        | The Lambda failed or took longer than 10 seconds                                                                                            | Read the log. If it began with a deployment, [go back](#go-back-to-an-earlier-version)                                                                                           |
| `throttles`     | More requests at once than the account allows; a new account has a low limit                                                                | [Ask AWS for more](deployment.md#more-than-10-requests-at-the-same-time). Is it an attack? See `4xx`                                                                             |
| `5xx`           | Five or more server errors in five minutes                                                                                                  | Read the log, and look at the [AWS status page](https://health.aws.amazon.com). 503 without errors in the log: the table or Lambda is at its limit, see `writes` and `throttles` |
| `4xx`           | 500 or more refused requests in five minutes                                                                                                | Mostly 401: somebody tries tokens, or the site has the wrong client id. Mostly 429: the limits do their work                                                                     |
| `writes`        | 60,000 write units in five minutes, a fifth of [what the table takes](costs.md#the-worst-day). A whole day like that costs about 26 dollars | [Find the account](#find-and-lock-out-an-account). Somebody who restores a very large backup can cause it once, too                                                              |
| `balance-drift` | The balances of a group do not add up to 0                                                                                                  | [Work out the balances again](#work-out-the-balances-of-a-group-again), and look for the cause: this must never happen                                                           |
| Budget          | 80 % of the monthly amount is spent, or 100 % is expected                                                                                   | Open the Cost Explorer. [Costs](costs.md) says what is normal                                                                                                                    |

## Stop everything

This stops all requests and jobs at once and deletes nothing. The site keeps showing what people have on their devices, and holds back new expenses until the API answers again.

```bash
uv run aws lambda put-function-concurrency --function-name "$lambda" --reserved-concurrent-executions 0
```

Start again:

```bash
uv run aws lambda delete-function-concurrency --function-name "$lambda"
```

## Find and lock out an account

Who sent the most requests in the last hour?

```bash
query="$(uv run aws logs start-query --log-group-name "/aws/vendedlogs/fairbuddy-$STACK-access" \
  --start-time "$(($(date +%s) - 3600))" --end-time "$(date +%s)" --query queryId --output text \
  --query-string 'stats count(*) as requests by account | sort requests desc | limit 10')"
sleep 5
uv run aws logs get-query-results --query-id "$query" --query "results[*][?field!='@ptr'].value" --output table
```

An account of `-` means requests without a valid token, and previews of invitations. Those cannot be locked out one by one; the limits per second hold them back.

Lock the account out:

```bash
pool="$(cd infrastructure && pulumi stack output user_pool_id --stack "$STACK")"
uv run aws cognito-idp admin-disable-user --user-pool-id "$pool" --username "<account>"
```

It can no longer sign in or refresh. The access token that it already has works for up to 30 minutes, because API Gateway does not ask Cognito. If you cannot wait, [stop everything](#stop-everything) for that long. `admin-enable-user` lets the person in again. Nothing of their data is deleted.

## No code mails arrive

People see "We cannot send the email right now" when they sign up or reset a password. Without SES, Cognito sends at most 50 emails a day for the whole AWS account, and today's are used up.

- For one person who cannot wait, [create the account by hand](deployment.md#create-an-account-by-hand).
- For good, [set up SES](deployment.md#more-than-50-new-accounts-a-day).

If only one person gets no mail, it is usually in their spam folder, or the address is wrong.

## Somebody lost a device or cannot sign in

People can help themselves, without you:

1. Sign in with email and password on another device. "Forgot password" sends a code to the email address.
1. In Settings, remove the passkeys of the lost device, then choose "Sign out everywhere". In this order: a passkey that is still there signs in again.
1. Add a passkey on the new device.

A passkey on a lost device opens only with the face, the finger or the code of its owner. Passkeys that Apple, Google or a password manager keeps are on the new device again after signing in there.

If the person cannot reach the email address either, be sure who is asking. Then set a new password with [`admin-set-user-password`](deployment.md#create-an-account-by-hand), and the person goes on with step 2. Cognito has no command with which you could list or remove passkeys of others. If somebody else might have added one, [lock the account](#find-and-lock-out-an-account) until the person is there.

## The address of the site changes

Passkeys belong to the domain in `fairbuddy:passkeyDomain`. After a move to another one the old ones do not work any more, and nothing can take them along.

1. Tell people before: they need their password once, or "Forgot password".
1. Set the new `SITE_URL` and `PASSKEY_DOMAIN`, deploy, and [tell the site](deployment.md#5-tell-the-site).
1. Everybody signs in with the password and adds a passkey again. Old ones that Settings still lists can be removed.

If only the name below the same domain changes, for example from `app.example.com` to `money.example.com`, and `passkeyDomain` is `example.com`, all passkeys go on working.

## Go back to an earlier version

If [GitHub deploys](deployment.md#after-every-merge), revert the change on `main`. That takes as long as CI. If it is urgent, do the following, and revert it on `main` afterwards; until then every merge brings the fault back.

```bash
git switch --detach v1.2.3
./buddy.sh pulumi deploy
```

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
    ```

1. Give the new table to the stack. Only the record of the table itself changes; Pulumi then corrects the Lambda, its permissions and the protection.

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

    The preview must show an update of the table, the Lambda and its policy, and no `replace`. If something is wrong, import `before.json` again.

1. Start everything again and look at a group.

1. Delete `before.json` and `after.json`. Keep the old table until you are sure, then switch off its deletion protection and delete it.

To bring back a single group, restore in the same way but leave out steps 1 and 3. Then copy the items whose `pk` is `GROUP#<id>` from the new table to the old one, and [work out its balances](#work-out-the-balances-of-a-group-again).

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

A table that you replaced after a restore stays: it is no longer part of the stack.

## A deployment fails

| Message                                          | Do                                                                                                                                                                |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `the stack is currently locked`                  | Another deployment is running. If none is: `pulumi cancel --stack "$STACK"` in `infrastructure`                                                                   |
| `AccessDenied` in the workflow **Go live**       | It may not change what holds data, nor create new kinds of things: [deploy it yourself](deployment.md#after-every-merge)                                          |
| `incorrect passphrase`                           | The passphrase does not fit the stack; see [Deployment](deployment.md#3-choose-a-name-and-a-passphrase), or [the random one](deployment.md#the-random-passphrase) |
| `ResourceAlreadyExistsException` for a log group | A log group of an earlier stack with the same name is left. Delete `/aws/lambda/fairbuddy-<stack>-api` or `/aws/vendedlogs/fairbuddy-<stack>-access`              |
| `cannot be deleted because it is protected`      | Pulumi wants to replace something that holds data. Stop and find out why                                                                                          |
| `Your account must be verified` for CloudFront   | Write to AWS support, and deploy without `HOST_SITE` until they answer                                                                                            |

## After the first deployment

Some things can only be seen on real AWS. Check them once, and again after larger changes to sign-in or infrastructure.

1. Sign up on the site. The browser console shows no CORS error from Cognito, and a wrong password gives a readable message.
1. The API accepts the access token and answers 403 to the ID token.
1. A preflight gets a 2xx answer although there is no `OPTIONS` route, and 401 and 429 carry CORS headers. `./buddy.sh test load` checks the first part.
1. Refreshing gives a new refresh token, and the old one fails after 30 seconds. "Forgot password" works for a confirmed, an unconfirmed and an unknown address.
1. Add a passkey in Settings, sign out, sign in with it, and remove it. If Settings has no "Add passkey", the [domain](deployment.md#passkeys) does not fit the address of the site.
1. A photo can be attached. The upload form refuses 2 MB, a wrong type, an expired form and a changed key. Attaching an id that was never uploaded answers `image_missing`, not 500.
1. A second deployment right after the first one shows no changes, above all none for the user pool.
1. The code mail arrives and is readable in both languages.
1. `Init Duration` in the log is below one second. If not, add botocore to the package, so that its compiled files are included.
1. Two banking apps read the bank QR code (cancel before you approve), and your own PayPal link opens with the right cents.
1. With `hostSite`: `/groups/` opens directly, an unknown address shows the 404 page with status 404, and the installed app starts offline.
