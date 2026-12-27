# Costs

Almost everything is billed by use. Without any use a stack costs next to nothing; with 1,000 active people it is about 3 US dollars a month before AWS deducts its free amounts.

Prices are for `eu-central-1` (Frankfurt) without tax, read on 2026-12-25. What push messages use is estimated, not measured.

## For 1,000 active people a month

Assumed per person and month: 200 requests to the API, 10 changes, 3 photos of 300 kB, 2 emails.

| Service                          | Used                                                   | Price                                | US dollars | Free each month              |
| -------------------------------- | ------------------------------------------------------ | ------------------------------------ | ---------- | ---------------------------- |
| Cognito Essentials               | 1,000 people                                           | 0.015 per person above the free ones | 0.00       | 10,000 people                |
| API Gateway                      | 0.2 million requests                                   | 1.20 per million                     | 0.24       |                              |
| Lambda, compute                  | 20,900 GB-seconds (0.1 s at 1 GB, sweep included)      | 0.0000133334 per GB-second           | 0.28       | 400,000 GB-seconds           |
| Lambda, push messages            | 5,000 GB-seconds (one run of 1 s at 0.5 GB per change) | the same                             | 0.07       | of these                     |
| Lambda, requests                 | 0.22 million                                           | 0.20 per million                     | 0.04       | 1 million                    |
| DynamoDB, reading                | 4.25 million units (20 per request, 25 per message)    | 0.1525 per million                   | 0.65       |                              |
| DynamoDB, writing                | 0.15 million units (15 per change)                     | 0.7625 per million                   | 0.11       |                              |
| DynamoDB, storage                | 0.5 GB                                                 | 0.306 per GB                         | 0.00       | 25 GB                        |
| DynamoDB, recovery               | 0.5 GB                                                 | 0.2448 per GB                        | 0.12       |                              |
| S3, storage after a year         | 10.8 GB                                                | 0.0245 per GB                        | 0.26       |                              |
| S3, requests                     | 6,000 writes, 20,000 reads                             | 0.0054 per 1,000; 0.0043 per 10,000  | 0.04       |                              |
| CloudWatch, logs                 | 0.24 GB                                                | 0.63 per GB                          | 0.15       | 5 GB                         |
| CloudWatch, alarms               | 8 alarms, 1 metric                                     | 0.10 per alarm, 0.30 per metric      | 1.10       | 10 alarms, 10 metrics        |
| SES, if set up                   | 2,000 emails                                           | 0.10 per 1,000                       | 0.20       |                              |
| Data to the internet             | 2 GB                                                   | 0.09 per GB                          | 0.18       |                              |
| EventBridge, budget, alarm mails | 8,760 sweeps                                           |                                      | 0.00       | 14 million; all; 1,000 mails |
| **Sum**                          |                                                        |                                      | **3.45**   |                              |

Free amounts count per account, not per stack. With them, the same use costs less than 2 dollars. GitHub Pages costs nothing, and neither do the push services of Google, Apple, Mozilla and Microsoft, the stream that Lambda reads, and what DynamoDB removes by itself.

## A limit for accounts

With [`maxAccounts`](deployment.md#only-people-you-know) no service is added that has a fixed price of its own.

|                     | Used                                                   | Free each month                                   |
| ------------------- | ------------------------------------------------------ | ------------------------------------------------- |
| Gate                | One run of a small Lambda for each sign-up             | With the other Lambdas                            |
| Requests for access | At most 20 mails a day to the owner, about 600 a month | 1,000 mails                                       |
| Watching the gate   | 2 alarms for 0.10 dollars each, 1 metric for 0.30      | With the others: 10 of 10 alarms, 2 of 10 metrics |

A second stack in the same account uses up the free alarms; then each one costs 10 cents a month.

## Hosting with CloudFront

|                                                | Price                                       | Free each month |
| ---------------------------------------------- | ------------------------------------------- | --------------- |
| Data to Europe                                 | 0.085 per GB                                | 1 TB            |
| Requests                                       | 0.012 per 10,000                            | 10 million      |
| Two small functions, for addresses and headers | 0.10 per million                            | 2 million       |
| Clearing the cache                             | 0.005 per path; one publication is one path | 1,000 paths     |

A first visit loads at most about 0.6 MB with up to 125 requests, later ones nearly nothing. After each publication every device asks for about 73 files again. 1,000 people stay far below the free amounts.

With `fairbuddy:freePlan` CloudFront costs nothing, however much is loaded, and neither does the firewall that [the plan](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html) asks for. It is meant for 1 million requests and 100 GB a month, about 13,000 times that a device gets a new version. AWS writes at 50, 80 and 100 % of that, and may deliver more slowly after some months above it. Without the plan the same firewall would be 6 dollars a month, and 7.30 from February 2027, plus 0.60 per million requests.

## What makes it grow

1. **People.** Above 10,000 active people a month each one costs 1.5 cents: 20,000 people are 150 dollars, and Cognito is then by far the largest item.
1. **Photos.** They pile up. 10,000 people with these habits add about 9 GB a month, so the bill grows by 22 cents each month.
1. **Long lists.** Opening a group for the first time reads all its entries, 200 per request. Later visits read only what changed.
1. **Attacks.** See below.

## The worst day

Whoever has an account can send requests that cost money, and anybody can load the site. These limits hold, whatever they send:

| What                                        | Limit                                                                                                                                                                                                                    | US dollars a day at the limit                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------- |
| DynamoDB, writing                           | 1,000 units per second for the table, and 1,000 for its index                                                                                                                                                            | 132                                                                   |
| DynamoDB, reading                           | 3,000 units per second for the table, and 3,000 for its index                                                                                                                                                            | 79                                                                    |
| Lambda                                      | 50 requests per second; here with 1 second each, 10 seconds are possible                                                                                                                                                 | 58                                                                    |
| Lambda for push messages                    | One run at a time for each shard of the stream, so probably four; here all day long                                                                                                                                      | 2                                                                     |
| Gate and its log, with a limit for accounts | 50 sign-ups per second, [the limit of Cognito](https://docs.aws.amazon.com/cognito/latest/developerguide/quotas.html), and nobody needs an account; here with 0.1 seconds and 1.5 kB of log each, 5 seconds are possible | 11                                                                    |
| API Gateway and its log                     | 50 requests per second                                                                                                                                                                                                   | 6                                                                     |
| Data to the internet                        | None of its own                                                                                                                                                                                                          | 90 per terabyte                                                       |
| Uploads to S3                               | None: a signed form works again and again for 5 minutes, past the API                                                                                                                                                    | 9 per terabyte                                                        |
| CloudFront, with hosting                    | None, and nobody needs an account; with `freePlan` about 10,000 requests in 5 minutes for each address                                                                                                                   | 85 per terabyte after the first of the month; with `freePlan` nothing |

A day of writing at the limit also leaves about 90 GB behind, which cost about 35 dollars for each month they stay. Uploads that nobody attaches are gone after four days at the latest.

The runs for push messages count towards the [number of Lambdas](deployment.md#more-than-10-requests-at-the-same-time) that an account may use at once. With a new account's 10, a flood of changes can take about four of them from the API, and messages come late or not at all. The runs of the gate count, too.

DynamoDB calls its limits targets: for a short time it lets through more. AWS does not say whether requests without a valid token are billed. If they are, a whole month of them at the limit, 130 million, is 156 dollars, and 16 for the log.

Anybody may ask for access, if accounts are limited. That is held back twice, by 5 requests per second and 20 mails a day, and costs nothing that would show here.

The alarms `requests`, `writes`, `4xx`, `5xx` and `gate-requests` go off within minutes. The [runbook](runbook.md#find-and-lock-out-an-account) says how to find the account and lock it out. Do not wait for the budget: AWS works it out only up to three times a day. Of downloads, from S3 or CloudFront, only the budget warns; with `freePlan` those from CloudFront cost nothing. An alarm for CloudFront would have to be in another region, with a topic and a confirmed address of its own, and come only some hours earlier.

## Keep an eye on it

Set `fairbuddy:alertEmail`. AWS then writes when 80 % of `monthlyBudgetUsd` (10 dollars by default) is spent, or when the forecast exceeds it. The budget counts the whole account.

## Why not Infracost

Infracost lists Pulumi as planned, not as supported. Even with support it would show zeros here, because nearly every resource is billed by use and has no fixed price. The table above and the budget do the job. We will look again when Infracost reads Pulumi programs.

## Sources

- Price lists of AWS for the region, `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/eu-central-1/index.json`: `AmazonApiGateway`, `AWSLambda`, `AmazonDynamoDB`, `AmazonS3`, `AmazonCognito`, `AmazonCloudWatch`, `AWSEvents`, `AmazonSNS`, `AmazonSES`, `AWSDataTransfer`; for CloudFront without the region.
- Free amounts: [Cognito](https://aws.amazon.com/cognito/pricing/), [Lambda](https://aws.amazon.com/lambda/pricing/), [DynamoDB](https://aws.amazon.com/dynamodb/pricing/on-demand/), [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/), [CloudFront](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/), [WAF](https://aws.amazon.com/waf/pricing/), [Budgets](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/). SNS and EventBridge name them in the price list.
