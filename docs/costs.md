# Costs

Almost everything is billed by use. Without any use a stack costs next to nothing; with 1,000 active people it is about 3 US dollars a month before AWS deducts its free amounts.

Prices are for `eu-central-1` (Frankfurt) without tax, read on 2026-12-25.

## For 1,000 active people a month

Assumed per person and month: 200 requests to the API, 10 changes, 3 photos of 300 kB, 2 emails.

| Service                          | Used                                              | Price                                | US dollars | Free each month              |
| -------------------------------- | ------------------------------------------------- | ------------------------------------ | ---------- | ---------------------------- |
| Cognito Essentials               | 1,000 people                                      | 0.015 per person above the free ones | 0.00       | 10,000 people                |
| API Gateway                      | 0.2 million requests                              | 1.20 per million                     | 0.24       |                              |
| Lambda, compute                  | 20,900 GB-seconds (0.1 s at 1 GB, sweep included) | 0.0000133334 per GB-second           | 0.28       | 400,000 GB-seconds           |
| Lambda, requests                 | 0.21 million                                      | 0.20 per million                     | 0.04       | 1 million                    |
| DynamoDB, reading                | 4 million units (20 per request)                  | 0.1525 per million                   | 0.61       |                              |
| DynamoDB, writing                | 0.15 million units (15 per change)                | 0.7625 per million                   | 0.11       |                              |
| DynamoDB, storage                | 0.5 GB                                            | 0.306 per GB                         | 0.00       | 25 GB                        |
| DynamoDB, recovery               | 0.5 GB                                            | 0.2448 per GB                        | 0.12       |                              |
| S3, storage after a year         | 10.8 GB                                           | 0.0245 per GB                        | 0.26       |                              |
| S3, requests                     | 6,000 writes, 20,000 reads                        | 0.0054 per 1,000; 0.0043 per 10,000  | 0.04       |                              |
| CloudWatch, logs                 | 0.2 GB                                            | 0.63 per GB                          | 0.13       | 5 GB                         |
| CloudWatch, alarms               | 5 alarms, 1 metric                                | 0.10 per alarm, 0.30 per metric      | 0.80       | 10 alarms, 10 metrics        |
| SES, if set up                   | 2,000 emails                                      | 0.10 per 1,000                       | 0.20       |                              |
| Data to the internet             | 2 GB                                              | 0.09 per GB                          | 0.18       |                              |
| EventBridge, budget, alarm mails | 8,760 sweeps                                      |                                      | 0.00       | 14 million; all; 1,000 mails |
| **Sum**                          |                                                   |                                      | **3.02**   |                              |

Free amounts count per account, not per stack. With them, the same use costs less than 2 dollars. GitHub Pages costs nothing.

## Hosting with CloudFront

|                    | Price                                       | Free each month |
| ------------------ | ------------------------------------------- | --------------- |
| Data to Europe     | 0.085 per GB                                | 1 TB            |
| Requests           | 0.012 per 10,000                            | 10 million      |
| Address rewriting  | 0.10 per million                            | 2 million       |
| Clearing the cache | 0.005 per path; one publication is one path | 1,000 paths     |

A first visit loads at most about 0.6 MB, later ones nearly nothing. 1,000 people stay far below the free amounts.

## What makes it grow

1. **People.** Above 10,000 active people a month each one costs 1.5 cents: 20,000 people are 150 dollars, and Cognito is then by far the largest item.
1. **Photos.** They pile up. 10,000 people with these habits add about 9 GB a month, so the bill grows by 22 cents each month.
1. **Long lists.** Opening a group for the first time reads up to 200 entries. Later visits read only what changed.
1. **Attacks.** At the limit of 50 requests per second, a whole month of refused requests is 130 million. AWS does not say whether requests without a valid token are billed; if they are, that is 156 dollars. The budget warning comes long before that.

## Keep an eye on it

Set `fairbuddy:alertEmail`. AWS then writes when 80 % of `monthlyBudgetUsd` (10 dollars by default) is spent, or when the forecast exceeds it. The budget counts the whole account.

## Why not Infracost

Infracost lists Pulumi as planned, not as supported. Even with support it would show zeros here, because nearly every resource is billed by use and has no fixed price. The table above and the budget do the job. We will look again when Infracost reads Pulumi programs.

## Sources

- Price lists of AWS for the region, `https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws/<service>/current/eu-central-1/index.json`: `AmazonApiGateway`, `AWSLambda`, `AmazonDynamoDB`, `AmazonS3`, `AmazonCognito`, `AmazonCloudWatch`, `AWSEvents`, `AmazonSNS`, `AmazonSES`, `AWSDataTransfer`; for CloudFront without the region.
- Free amounts: [Cognito](https://aws.amazon.com/cognito/pricing/), [Lambda](https://aws.amazon.com/lambda/pricing/), [DynamoDB](https://aws.amazon.com/dynamodb/pricing/on-demand/), [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/), [CloudFront](https://aws.amazon.com/cloudfront/pricing/pay-as-you-go/), [Budgets](https://aws.amazon.com/aws-cost-management/aws-budgets/pricing/). SNS and EventBridge name them in the price list.
