"""Sends alarms and budget warnings to `fairbuddy:alertEmail`; without that setting there are none."""

import pulumi_aws as aws
from api import REQUESTS_PER_SECOND, api
from dynamodb import WRITE_UNITS, table
from function import function, log_group
from notify import notify
from settings import alert_email, config, prefix

FIVE_MINUTES = 300
DRIFT_METRIC = "BalanceDrift"
# A fifth of what the table takes. At the limit itself the API answers with 503, and the alarm "5xx" sees that.
MANY_WRITES = WRITE_UNITS * FIVE_MINUTES // 5
# A third of what the API lets through. None of the other alarms sees somebody who only reads.
MANY_REQUESTS = REQUESTS_PER_SECOND * FIVE_MINUTES // 3

budget_usd = config.get_int("monthlyBudgetUsd") or 10

if alert_email:
    topic = aws.sns.Topic(f"{prefix}-alarms")
    aws.sns.TopicSubscription(f"{prefix}-alarms", topic=topic.arn, protocol="email", endpoint=alert_email)

    aws.cloudwatch.LogMetricFilter(
        f"{prefix}-balance-drift",
        log_group_name=log_group.name,
        pattern='"balance_drift"',
        metric_transformation=aws.cloudwatch.LogMetricFilterMetricTransformationArgs(
            namespace=prefix,
            name=DRIFT_METRIC,
            value="1",
        ),
    )

    for name, namespace, metric, dimensions, threshold, meaning in (
        ("errors", "AWS/Lambda", "Errors", {"FunctionName": function.name}, 1, "The Lambda failed or timed out."),
        ("throttles", "AWS/Lambda", "Throttles", {"FunctionName": function.name}, 1, "Lambda ran out of concurrency."),
        ("notify-errors", "AWS/Lambda", "Errors", {"FunctionName": notify.name}, 1, "Push messages were not sent."),
        ("5xx", "AWS/ApiGateway", "5xx", {"ApiId": api.id}, 5, "The API answers with server errors."),
        ("4xx", "AWS/ApiGateway", "4xx", {"ApiId": api.id}, 500, "Many refused requests: an attack or a broken build."),
        ("requests", "AWS/ApiGateway", "Count", {"ApiId": api.id}, MANY_REQUESTS, "Many requests, which cost money."),
        (
            "writes",
            "AWS/DynamoDB",
            "ConsumedWriteCapacityUnits",
            {"TableName": table.name},
            MANY_WRITES,
            "Somebody writes a lot, which costs money.",
        ),
        ("balance-drift", prefix, DRIFT_METRIC, None, 1, "The balances of a group do not add up to 0."),
    ):
        aws.cloudwatch.MetricAlarm(
            f"{prefix}-{name}",
            alarm_description=f"{meaning} See docs/runbook.md.",
            namespace=namespace,
            metric_name=metric,
            dimensions=dimensions,
            statistic="Sum",
            period=FIVE_MINUTES,
            evaluation_periods=1,
            comparison_operator="GreaterThanOrEqualToThreshold",
            threshold=threshold,
            treat_missing_data="notBreaching",
            alarm_actions=[topic.arn],
            ok_actions=[topic.arn],
        )

    aws.budgets.Budget(
        prefix,
        budget_type="COST",
        limit_amount=str(budget_usd),
        limit_unit="USD",
        time_unit="MONTHLY",
        notifications=[
            aws.budgets.BudgetNotificationArgs(
                comparison_operator="GREATER_THAN",
                notification_type=kind,
                threshold=percent,
                threshold_type="PERCENTAGE",
                subscriber_email_addresses=[alert_email],
            )
            for kind, percent in (("ACTUAL", 80), ("FORECASTED", 100))
        ],
    )
