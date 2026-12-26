# Infrastructure

One Pulumi program in `infrastructure/`, one stack per deployment. Every name starts with `fairbuddy-<stack>`, and nothing has a name that is unique beyond the account, so stacks do not collide. [Deployment](deployment.md) has the settings.

## What is there

| Module                      | Resources                                                                                                                                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `dynamodb.py`               | The table with one index and a stream of keys, billed per request up to a [limit per second](costs.md#the-worst-day), point-in-time recovery always on |
| `cognito.py`                | User pool (Essentials) for sign-in with a password or a passkey, and the public client of the site                                                     |
| `images.py`                 | Private bucket for photos of receipts, groups and people, encrypted, with versions                                                                     |
| `function.py`               | The Lambda of the API (Python 3.14, arm64, 1024 MB, 10 seconds), its role and its log group                                                            |
| `notify.py`                 | The Lambda for [push messages](architecture.md#push-messages) (512 MB, 20 seconds), its role, its log group, and what connects it to the stream        |
| `vapid.py`                  | The key pair that signs push messages                                                                                                                  |
| `api.py`                    | HTTP API, authorizer, routes, stage with limits, access log                                                                                            |
| `jobs.py`                   | A rule that starts the sweep every 5 minutes                                                                                                           |
| `alarms.py`                 | With `alertEmail`: topic, alarms, budget                                                                                                               |
| `certificate.py`            | With `domain`: certificate for the site, and the DNS entry it needs                                                                                    |
| `cname.py`                  | With `cloudflareZone`: DNS entries for the domain                                                                                                      |
| `hosting.py`                | With `hostSite`: private bucket, CloudFront distribution, address rewriting, security headers                                                          |
| `settings.py`, `buckets.py` | Settings and protection; what all buckets have in common                                                                                               |

Outputs: `api_url`, `auth_url`, `user_pool_id`, `user_pool_client_id`, `passkey_domain`, `images_url`, `push_key`, `table_name`, and with hosting `site_url`, `site_bucket`, `site_distribution_id`. With `domain` but without `cloudflareZone` also the DNS entries to add, `certificate_record` and `site_record`.

## What must never be lost

| Resource                                                               | Holds data        | With `fairbuddy:protect` set to `true`                                                                                                                                                                              |
| ---------------------------------------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Table                                                                  | yes               | Pulumi and AWS refuse to delete it; can be restored to any second of the last 35 days                                                                                                                               |
| User pool                                                              | yes               | Pulumi and AWS refuse to delete it; there is no backup, and a new pool means new user ids, passwords and passkeys                                                                                                   |
| Image bucket                                                           | yes               | Pulumi refuses to delete it, AWS refuses while it is not empty; old versions of pictures stay for 30 days, those of faces and of uploads that nobody attached for one                                               |
| Key pair for push messages                                             | yes               | Pulumi refuses to delete it. It exists only in the state, encrypted. With a new pair every device hears nothing until it has opened a [site built with the new key](runbook.md#change-the-key-of-the-push-messages) |
| State bucket of Pulumi                                                 | yes               | Outside the stack; with versions, encrypted, not public                                                                                                                                                             |
| SES sender, and DNS without `cloudflareZone`                           | outside the stack | Referenced by name only                                                                                                                                                                                             |
| Certificate, and DNS entries with `cloudflareZone`                     | no                | They hold no data, and a deployment makes them anew                                                                                                                                                                 |
| User pool client, API, stage                                           | no                | Not protected, but their addresses are built into the site: when they are replaced, [the site must be built again](deployment.md#5-tell-the-site)                                                                   |
| Site bucket and distribution                                           | no                | Not protected; the content comes from the repository, but the address is lost with the distribution, and all passkeys with the address                                                                              |
| Log groups                                                             | no                | Kept for 14 days: `/aws/lambda/fairbuddy-<stack>-api` and `/aws/lambda/fairbuddy-<stack>-notify` for errors, `/aws/vendedlogs/fairbuddy-<stack>-access` with one line per request                                   |
| Lambdas, roles, connection to the stream, routes, rule, alarms, budget | no                | Can be created again at any time                                                                                                                                                                                    |

A stack with real data must have `protect: true`. A test keeps two lists of resource types, with data and without. A new type that is in neither list fails the test, so whoever adds one has to decide.

## Who may do what

| Who                                     | May                                                                                                                                                                       |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Anybody                                 | `GET /public/invites/{code}`, 5 requests per second; answers to CORS preflights                                                                                           |
| Holder of an access token of our client | All other routes, 50 requests per second for everybody together                                                                                                           |
| The Lambda of the API                   | Read and write items of this table, query its index, read and write under `pending/` and `images/`, list the image bucket, write to its log group                         |
| The Lambda for push messages            | Read the stream; read items of groups; of a link between a person and a group only whether it is seen, archived or muted; read and delete devices; write to its log group |
| CloudFront                              | Read the site bucket, only for this distribution                                                                                                                          |

No permission has a `*` as its resource, and no managed policy is used. All buckets block public access and refuse plain HTTP.

## Hosting

With `hostSite` the site is served over HTTP/2 and HTTP/3, compressed, HTTPS only, from the cheapest price class (Europe, North America and Israel).

- A small function at the edge turns `/groups/` and `/groups` into `/groups/index.html`.
- Files under `/_next/static/` have a hash in their name and are cached for a year. Browsers ask again for everything else, and CloudFront keeps it for five minutes; `publish-site` clears it at once.
- `publish-site` uploads the hashed files first and removes old ones last, so no page ever names a file that is missing.
- Headers: HSTS, no framing, no content sniffing, strict referrer, no camera, microphone or location. The content security policy with the address of the API is in the HTML files.
- That last point also keeps the deployment free of a circle: the API and the image bucket need the address of the distribution for CORS, and the distribution needs nothing from them.

## Change it

`./buddy.sh test unit` runs the program against mocks and checks permissions, sign-in, origins, protection, push messages and hosting. `./buddy.sh pulumi deploy` shows the changes before it makes them. Read that list: a line with `replace` on the table, the user pool or the image bucket means that data is lost.

Two properties can never change without a replacement: the keys of the table, and that email addresses are not case-sensitive.
